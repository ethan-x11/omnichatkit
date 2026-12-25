"""Saved chats in one local SQLite file."""
import json
import re
import sqlite3
import time
from contextlib import contextmanager, suppress
from functools import lru_cache
from pathlib import Path
from uuid import uuid4

from app.core.config import BACKEND, get_settings

SCHEMA = """
CREATE TABLE IF NOT EXISTS sessions (
    id TEXT PRIMARY KEY, create_key TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
    created INTEGER NOT NULL, updated INTEGER NOT NULL, pinned INTEGER NOT NULL, archived INTEGER NOT NULL,
    tags TEXT NOT NULL, model_id TEXT, model_parameters TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS messages (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, id TEXT NOT NULL,
    body TEXT NOT NULL, PRIMARY KEY (session_id, id));
"""
# A copied chat has the same surfaces as the first one, so their IDs are only unique within a chat.
SURFACES = """
CREATE TABLE IF NOT EXISTS surfaces (
    session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, id TEXT NOT NULL,
    body TEXT NOT NULL, PRIMARY KEY (session_id, id));
"""
# API field -> column. Only these names reach the SQL text.
COLUMNS = {"title": "title", "pinned": "pinned", "archived": "archived", "tags": "tags",
           "modelId": "model_id", "modelParameters": "model_parameters"}


class Missing(Exception):
    """No such chat."""


class Stale(Exception):
    """The chat changed since the caller read it."""


def now():
    return time.time_ns() // 1_000_000


def etag(version):
    return f'"{version}"'


def column(value):
    return json.dumps(value) if isinstance(value, (dict, list)) else int(value) if isinstance(value, bool) else value


def record(row):
    return {"id": row["id"], "title": row["title"], "createdAtMs": row["created"], "updatedAtMs": row["updated"],
            "pinned": bool(row["pinned"]), "archived": bool(row["archived"]), "tags": json.loads(row["tags"]),
            "modelId": row["model_id"], "modelParameters": json.loads(row["model_parameters"]),
            "etag": etag(row["version"])}


class SessionStore:
    def __init__(self, path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self.open() as db:
            db.executescript(SCHEMA)
        with self.open(write=True) as db:
            # Files from before surfaces were unique per chat. All of it happens in one transaction, or none of it.
            old = [row["name"] for row in db.execute("PRAGMA table_info(surfaces)") if row["pk"]] == ["id"]
            if old:
                db.execute("ALTER TABLE surfaces RENAME TO old_surfaces")
            db.execute(SURFACES)
            if old:
                # The agents number the surfaces of a chat in this order.
                db.execute("INSERT INTO surfaces SELECT session_id, id, body FROM old_surfaces ORDER BY rowid")
                db.execute("DROP TABLE old_surfaces")

    @contextmanager
    def open(self, write=False):
        """One connection and transaction per call, so any worker thread can use the store."""
        db = sqlite3.connect(self.path, timeout=5, isolation_level=None)
        try:
            db.row_factory = sqlite3.Row
            # SQLite's own lower() only knows ASCII.
            db.create_function("fold", 1, str.casefold, deterministic=True)
            db.execute("PRAGMA foreign_keys = ON")
            db.execute("BEGIN IMMEDIATE" if write else "BEGIN")
            yield db
            if db.in_transaction:
                db.execute("COMMIT")
        finally:
            # Closing rolls back a transaction that did not finish.
            db.close()

    @staticmethod
    def find(db, id, match=None):
        row = db.execute("SELECT * FROM sessions WHERE id = ?", (id,)).fetchone()
        if not row:
            raise Missing(id)
        if match is not None and match != etag(row["version"]):
            raise Stale(id)
        return row

    def create(self, session, key):
        with self.open(write=True) as db:
            fields = [column(session[name]) for name in COLUMNS]
            # A repeated request gets the chat that the first one made.
            db.execute("INSERT INTO sessions (id, create_key, created, updated, " + ", ".join(COLUMNS.values())
                       + ") VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (create_key) DO NOTHING",
                       ("chat_"+uuid4().hex, key, session["createdAtMs"], session["updatedAtMs"], *fields))
            return record(db.execute("SELECT * FROM sessions WHERE create_key = ?", (key,)).fetchone())

    def list(self, limit, cursor=None, query="", archived=False, tag=None):
        where, values = ["archived = ?"], [int(archived)]
        if query.strip():
            where.append("instr(fold(title), ?) > 0")
            values.append(query.strip().casefold())
        if tag is not None:
            where.append("EXISTS (SELECT 1 FROM json_each(tags) WHERE value = ?)")
            values.append(tag)
        if cursor:
            # A position still works after the last chat of the previous page is deleted.
            match = re.fullmatch(r"([01]):(\d{1,16}):(\w{1,64})", cursor)
            if not match:
                raise ValueError("Invalid cursor")
            where.append("(-pinned, -updated, id) > (?, ?, ?)")
            values += [-int(match[1]), -int(match[2]), match[3]]
        with self.open() as db:
            rows = db.execute("SELECT * FROM sessions WHERE " + " AND ".join(where)
                              + " ORDER BY -pinned, -updated, id LIMIT ?", (*values, limit+1)).fetchall()
        page = [record(row) for row in rows[:limit]]
        last = rows[limit-1] if len(rows) > limit else None
        return {"sessions": page, "nextCursor": last and f"{last['pinned']}:{last['updated']}:{last['id']}"}

    def read(self, id):
        with self.open() as db:
            row = self.find(db, id)
            messages, surfaces = ([json.loads(body) for (body,) in db.execute(
                f"SELECT body FROM {table} WHERE session_id = ? ORDER BY rowid", (id,))]
                for table in ("messages", "surfaces"))
        return {"session": record(row), "messages": messages, "surfaces": surfaces}

    def update(self, id, changes, match=None):
        with self.open(write=True) as db:
            row = self.find(db, id, match)
            assignments = "".join(f", {COLUMNS[name]} = ?" for name in changes)
            db.execute(f"UPDATE sessions SET version = version + 1, updated = ?{assignments} WHERE id = ?",
                       (max(now(), row["updated"]), *map(column, changes.values()), id))
            return record(self.find(db, id))

    def delete(self, id, match=None):
        with self.open(write=True) as db:
            self.find(db, id, match)
            db.execute("DELETE FROM sessions WHERE id = ?", (id,))

    def append(self, id, messages, match=None):
        with self.open(write=True) as db:
            row = self.find(db, id, match)
            known = {key for (key,) in db.execute("SELECT id FROM messages WHERE session_id = ?", (id,))}
            for message in messages:
                if message["parentId"] is not None and message["parentId"] not in known:
                    raise ValueError("Unknown parent message")
                known.add(message["id"])
                # Sending a message again replaces it, so a retry after a lost reply is safe.
                db.execute("INSERT INTO messages VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET body = excluded.body",
                           (id, message["id"], json.dumps(message)))
            db.execute("UPDATE sessions SET version = version + 1, updated = ? WHERE id = ?",
                       (max(now(), row["updated"]), id))
            return etag(row["version"] + 1)

    def surfaces(self, id):
        with self.open() as db:
            rows = db.execute("SELECT id, body FROM surfaces WHERE session_id = ? ORDER BY rowid", (id,))
            return {row["id"]: json.loads(row["body"]) for row in rows}

    def change_surfaces(self, id, surfaces, removed=()):
        """The version of the chat stays the same. Otherwise the page's next message would count as outdated."""
        with self.open(write=True) as db:
            self.find(db, id)
            db.executemany("INSERT INTO surfaces VALUES (?, ?, ?) ON CONFLICT DO UPDATE SET body = excluded.body",
                           [(id, surface["surfaceId"], json.dumps(surface)) for surface in surfaces])
            db.executemany("DELETE FROM surfaces WHERE session_id = ? AND id = ?", [(id, key) for key in removed])

    # The agents also draw in temporary chats. Those are not in this file, so nothing is saved for them.
    def save_surface(self, session_id, surface):
        with suppress(Missing):
            self.change_surfaces(session_id, [surface])

    def delete_surface(self, session_id, id):
        with suppress(Missing):
            self.change_surfaces(session_id, [], [id])


@lru_cache
def store() -> SessionStore:
    return SessionStore(get_settings().chat_db or BACKEND / "data/chats.sqlite3")
