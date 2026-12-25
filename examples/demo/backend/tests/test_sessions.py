import json
import sqlite3

import pytest

from app.services import session_service

URL = "/api/sessions"


def create(api, key="key", **fields):
    return api.post(URL, headers={"Idempotency-Key": key}, json={
        "title": "First chat", "createdAtMs": 1000, "updatedAtMs": 1000, "pinned": False, "archived": False,
        "tags": [], "modelId": None, "modelParameters": {}, **fields})


def message(session, id, parent=None, role="user", text="Hi"):
    return {"id": id, "sessionId": session, "parentId": parent, "role": role, "createdAtMs": 1,
            "parts": [{"type": "text", "id": "text", "text": text, "isStreaming": False}]}


def append(api, id, *messages, **headers):
    return api.post(f"{URL}/{id}/messages", json={"messages": [*messages]}, headers=headers)


def test_saves_a_chat_until_it_is_deleted(api, saved):
    made = create(api, modelParameters={"temperature": 0.5, "stream": True}, tags=["work"])
    session = made.json()
    assert made.status_code == 201 and made.headers["etag"] == session["etag"]
    id = session["id"]
    first, reply = message(id, "a"), message(id, "b", "a", "assistant", "Olá 👋")
    assert append(api, id, first, reply, **{"If-Match": session["etag"]}).status_code == 200
    saved()
    found = api.get(f"{URL}/{id}")
    assert found.json()["messages"] == [first, reply] and found.json()["surfaces"] == []
    assert found.headers["etag"] == found.json()["session"]["etag"] != session["etag"]
    assert found.json()["session"]["modelParameters"] == {"temperature": 0.5, "stream": True}
    assert found.json()["session"]["updatedAtMs"] > 1000
    assert api.delete(f"{URL}/{id}").status_code == 204
    saved()
    assert api.get(f"{URL}/{id}").status_code == 404 and api.get(URL).json() == {"sessions": [], "nextCursor": None}


def test_repeated_requests_are_safe(api):
    id = create(api).json()["id"]
    assert create(api).json()["id"] == id and create(api, "other").json()["id"] != id
    append(api, id, message(id, "a"))
    append(api, id, message(id, "a", text="Again"), message(id, "b", "a"))
    assert [m["parts"][0]["text"] for m in api.get(f"{URL}/{id}").json()["messages"]] == ["Again", "Hi"]


def test_stale_changes_are_refused(api):
    session = create(api).json()
    id, old = session["id"], {"If-Match": session["etag"]}
    changed = api.patch(f"{URL}/{id}", json={"title": "Renamed", "pinned": True}, headers=old)
    assert (changed.json()["title"], changed.json()["pinned"], changed.json()["createdAtMs"]) == ("Renamed", True, 1000)
    for stale in (api.patch(f"{URL}/{id}", json={"title": "Lost"}, headers=old), append(api, id, message(id, "a"), **old),
                  api.delete(f"{URL}/{id}", headers=old)):
        assert stale.status_code == 412
    now = api.get(f"{URL}/{id}").json()
    assert now["session"]["title"] == "Renamed" and not now["messages"]
    assert api.delete(f"{URL}/{id}", headers={"If-Match": changed.headers["etag"]}).status_code == 204


def test_lists_pages_and_searches(api):
    for n in range(5):
        create(api, str(n), title=f"Chat {n}", updatedAtMs=1000 + n % 3, tags=["odd"] if n % 2 else [])
    create(api, "pin", title="ÄRGER 100%", pinned=True)
    create(api, "old", title="Chat old", archived=True)

    def titles(**query):
        return [s["title"] for s in api.get(URL, params=query).json()["sessions"]]
    everything = titles(limit=30)
    assert everything[:2] == ["ÄRGER 100%", "Chat 2"] and len(everything) == 6
    assert set(titles(tag="odd")) == {"Chat 1", "Chat 3"}
    pages, cursor = [], None
    while True:
        page = api.get(URL, params={"limit": 2, **({"cursor": cursor} if cursor else {})}).json()
        pages += [s["title"] for s in page["sessions"]]
        if not (cursor := page["nextCursor"]):
            break
        # The next page does not depend on this one.
        api.delete(f"{URL}/{page['sessions'][-1]['id']}")
    assert pages == everything
    assert titles(query="ärger 100%") == ["ÄRGER 100%"] and not titles(query="_") and not titles(query="' OR 1=1 --")
    assert titles(archived="true") == ["Chat old"]


def test_bad_requests(api):
    id = create(api).json()["id"]
    other = create(api, "other").json()["id"]
    assert api.post(URL, json={"title": "No key", "createdAtMs": 1, "updatedAtMs": 1}).status_code == 422
    for fields in ({"title": " "}, {"createdAtMs": -1}, {"tags": [1]}, {"modelParameters": {"a": {}}}):
        assert create(api, "bad", **fields).status_code == 422
    assert api.patch(f"{URL}/{id}", json={"title": None}).status_code == 422
    assert append(api, id, message(other, "a")).status_code == 422
    # Nothing is kept from a request that fails halfway.
    assert append(api, id, message(id, "a"), message(id, "b", "missing")).status_code == 422
    assert not api.get(f"{URL}/{id}").json()["messages"]
    for query in ({"limit": 0}, {"limit": 101}, {"cursor": "nonsense"}):
        assert api.get(URL, params=query).status_code == 422
    for status in (api.get(URL+"/none"), api.patch(URL+"/none", json={}), api.delete(URL+"/none"),
                   append(api, "none", message("none", "a"))):
        assert status.status_code == 404
    assert api.get(URL, headers={"Origin": "https://example.org"}).status_code == 403


def surface(id, text="Before", **data):
    return {"surfaceId": id, "catalogId": "c", "sendDataModel": False, "dataModel": data,
            "componentsById": {"root": {"id": "root", "component": "Text", "text": text}}}


def draw(api, id, *surfaces, removed=()):
    return api.patch(f"{URL}/{id}/surfaces", json={"surfaces": [*surfaces], "removedIds": [*removed]})


def test_saves_surfaces_as_the_page_shows_them(api, saved):
    made = create(api).json()
    id, old = made["id"], {"If-Match": made["etag"]}
    assert draw(api, id, surface("z"), surface("form", name="")).status_code == 204
    assert draw(api, id, surface("a"), surface("z", "After"), removed=["unknown"]).status_code == 204
    saved()
    stored = lambda: api.get(f"{URL}/{id}").json()
    # A changed surface keeps its place.
    assert stored()["surfaces"] == [surface("z", "After"), surface("form", name=""), surface("a")]
    changed = draw(api, id, surface("form", name="Olá 👋"), removed=["z", "a"])
    assert changed.status_code == 204 and not changed.content and stored()["surfaces"] == [surface("form", name="Olá 👋")]
    # The next message still fits to the version that the page knows.
    assert stored()["session"] == made and append(api, id, message(id, "a"), **old).status_code == 200


def test_refuses_surfaces_it_cannot_keep(api):
    id = create(api).json()["id"]
    assert draw(api, "none", surface("form")).status_code == 404
    bad = [{**surface("form"), "surfaceId": " "}, {**surface("form"), "dataModel": []}, {"surfaceId": "form"},
           surface("form", text="x" * 1_000_000)]
    for item in bad:
        assert draw(api, id, surface("fine"), item).status_code == 422
    assert draw(api, id, *[surface(str(n)) for n in range(201)]).status_code == 422
    assert draw(api, id, removed=["x"]*201).status_code == 422
    assert api.patch(f"{URL}/{id}/surfaces", json={"surfaces": []}).status_code == 422
    assert not api.get(f"{URL}/{id}").json()["surfaces"]


def test_two_chats_keep_the_same_surface_apart(api, saved):
    first, copy = create(api).json()["id"], create(api, "copy").json()["id"]
    stored = lambda id: api.get(f"{URL}/{id}").json()["surfaces"]
    for id in (first, copy):
        draw(api, id, surface("form", name=id), surface("card"))
    draw(api, copy, surface("form", name="Ada"), removed=["card"])
    assert stored(first) == [surface("form", name=first), surface("card")] and stored(copy) == [surface("form", name="Ada")]
    # The agents save through the same table. Their temporary chats are not in it.
    saved().save_surface("temporary", surface("form"))
    saved().delete_surface("temporary", "form")
    saved().delete_surface(first, "card")
    api.delete(f"{URL}/{first}")
    assert saved().surfaces(first) == {} and stored(copy) == [surface("form", name="Ada")]


def test_button_results_are_left_to_the_page(api):
    """An action names a surface, and two chats can have one with that name."""
    chats = [create(api, key).json()["id"] for key in ("first", "copy")]
    for id in chats:
        draw(api, id, surface("ui-1"))
    action = {"name": "buy", "context": {}, "surfaceId": "ui-1", "sourceComponentId": "x", "timestamp": "2025-01-01T12:00:00Z"}
    for origin in ({}, {"metadata": {"threadId": chats[1]}}):
        reply = api.post("/api/a2ui/action", json={"envelope": {"version": "1.0", "action": action}, **origin})
        assert reply.status_code == 200 and "buy" in reply.text
    assert all(api.get(f"{URL}/{id}").json()["surfaces"] == [surface("ui-1")] for id in chats)


OLD_SURFACES = """
CREATE TABLE surfaces (
    id TEXT PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE, body TEXT NOT NULL);
CREATE INDEX surfaces_by_session ON surfaces (session_id);
"""


@pytest.fixture
def old_file(tmp_path):
    """Two saved chats from before a surface ID could appear in more than one of them."""
    path = tmp_path / "old/chats.sqlite3"
    path.parent.mkdir()
    db = sqlite3.connect(path)
    db.executescript(session_service.SCHEMA + OLD_SURFACES)
    for id in ("chat_1", "chat_2"):
        db.execute("INSERT INTO sessions VALUES (?, ?, 'Old chat', 1, 1, 0, 0, '[]', NULL, '{}', 7)", (id, id))
        db.execute("INSERT INTO messages VALUES (?, 'a', ?)", (id, json.dumps(message(id, "a"))))
    for id, chat in (("ui-z", "chat_1"), ("ui-b", "chat_2"), ("ui-a", "chat_1")):
        db.execute("INSERT INTO surfaces VALUES (?, ?, ?)", (id, chat, json.dumps(surface(id, name="Zoë"))))
    db.commit()
    db.close()
    return path


def test_older_files_keep_every_chat(old_file):
    for _ in range(2):
        store = session_service.SessionStore(old_file)
        for id, names in (("chat_1", ["ui-z", "ui-a"]), ("chat_2", ["ui-b"])):
            found = store.read(id)
            assert found["surfaces"] == [surface(name, name="Zoë") for name in names]
            assert found["messages"] == [message(id, "a")] and found["session"]["etag"] == '"7"'
    store.save_surface("chat_2", surface("ui-z", "Copy"))
    assert store.surfaces("chat_1")["ui-z"] == surface("ui-z", name="Zoë") and [*store.surfaces("chat_2")] == ["ui-b", "ui-z"]
    store.delete("chat_1")
    assert store.surfaces("chat_1") == {}


def test_an_interrupted_change_leaves_the_old_file_alone(old_file, monkeypatch):
    def content():
        db = sqlite3.connect(old_file)
        try:
            return [*db.iterdump()]
        finally:
            db.close()
    before = content()
    with monkeypatch.context() as broken:
        broken.setattr(session_service, "SURFACES", session_service.SURFACES.replace("body TEXT NOT NULL", "body TEXT CHECK (0)"))
        with pytest.raises(sqlite3.IntegrityError):
            session_service.SessionStore(old_file)
    assert content() == before
    assert len(session_service.SessionStore(old_file).surfaces("chat_1")) == 2


def test_locked_file_asks_for_a_retry(api, monkeypatch):
    from app.routes import sessions
    from app.services.session_service import SessionStore
    store = sessions.store()
    session = create(api).json()
    real = sqlite3.connect
    monkeypatch.setattr("app.services.session_service.sqlite3.connect", lambda path, **o: real(path, **{**o, "timeout": .05}))
    blocker = real(store.path, isolation_level=None)
    try:
        blocker.execute("BEGIN IMMEDIATE")
        assert api.patch(f"{URL}/{session['id']}", json={"title": "Busy"}).status_code == 503
    finally:
        blocker.close()
    assert api.patch(f"{URL}/{session['id']}", json={"title": "Free"}).status_code == 200
