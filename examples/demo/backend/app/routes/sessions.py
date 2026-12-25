"""The session API that OmniChatKit's createApiSessionAdapter expects."""
import json
import logging
import sqlite3
from typing import Annotated, Literal

from fastapi import APIRouter, Header, HTTPException, Query, Response
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints

from app.services.session_service import Missing, Stale, store

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/sessions")
Name = Annotated[str, StringConstraints(min_length=1, max_length=256, pattern=r"\S")]
Key = Annotated[Name, Header(alias="Idempotency-Key")]
Match = Annotated[str | None, Header(alias="If-Match")]


class Patch(BaseModel):
    title: Name = ""
    pinned: bool = False
    archived: bool = False
    tags: list[Name] = Field(default=[], max_length=50)
    modelId: Name | None = None
    modelParameters: dict[str, bool | float | str] = Field(default={}, max_length=50)


class NewSession(Patch):
    title: Name
    createdAtMs: int = Field(ge=0, lt=2**53)
    updatedAtMs: int = Field(ge=0, lt=2**53)


class Message(BaseModel):
    # Parts keep every field OmniChatKit sends. It checks them again when it reads them.
    model_config = ConfigDict(extra="allow")
    id: Name
    sessionId: Name
    parentId: Name | None
    role: Literal["system", "user", "assistant", "tool"]
    parts: list[dict] = Field(max_length=1000)
    createdAtMs: int


class Append(BaseModel):
    messages: list[Message] = Field(max_length=100)


class Surface(BaseModel):
    # The page checks a surface again before it draws it.
    model_config = ConfigDict(extra="allow")
    surfaceId: Name
    catalogId: str = Field(max_length=2048)
    sendDataModel: bool
    dataModel: dict
    componentsById: dict[str, dict]


def small(surface: Surface):
    if len(json.dumps(surface.model_dump())) > 1_000_000:
        raise ValueError("Surface too large")
    return surface


class SurfaceChanges(BaseModel):
    surfaces: list[Annotated[Surface, AfterValidator(small)]] = Field(max_length=200)
    removedIds: list[Name] = Field(max_length=200)


def attempt(action, *args):
    try:
        return action(*args)
    except Missing:
        raise HTTPException(404, "Unknown session") from None
    except Stale:
        raise HTTPException(412, "The session changed") from None
    except ValueError:
        raise HTTPException(422, "Invalid request fields") from None
    except sqlite3.OperationalError as exc:
        # A locked file. OmniChatKit retries this status.
        logger.error("Chat storage unavailable (%s)", exc.sqlite_errorname)
        raise HTTPException(503, "Chat storage unavailable") from None


def tagged(response, session):
    response.headers["ETag"] = session["etag"]
    return session


@router.get("")
def list_sessions(limit: Annotated[int, Query(ge=1, le=100)] = 30, cursor: str | None = None,
                  query: Annotated[str, Query(max_length=256)] = "", archived: bool = False, tag: str | None = None):
    return attempt(store().list, limit, cursor, query, archived, tag)


@router.post("", status_code=201)
def create_session(session: NewSession, key: Key, response: Response):
    return tagged(response, attempt(store().create, session.model_dump(), key))


@router.get("/{id}")
def read_session(id: str, response: Response):
    snapshot = attempt(store().read, id)
    tagged(response, snapshot["session"])
    return snapshot


@router.patch("/{id}")
def update_session(id: str, changes: Patch, response: Response, match: Match = None):
    return tagged(response, attempt(store().update, id, changes.model_dump(exclude_unset=True), match))


@router.delete("/{id}", status_code=204)
def delete_session(id: str, match: Match = None):
    attempt(store().delete, id, match)


@router.post("/{id}/messages")
def append_messages(id: str, body: Append, response: Response, match: Match = None):
    messages = [message.model_dump() for message in body.messages]
    if any(message["sessionId"] != id for message in messages):
        raise HTTPException(422, "Invalid request fields")
    return tagged(response, {"etag": attempt(store().append, id, messages, match)})


@router.patch("/{id}/surfaces", status_code=204)
def save_surfaces(id: str, changes: SurfaceChanges):
    attempt(store().change_surfaces, id, [surface.model_dump() for surface in changes.surfaces], changes.removedIds)
