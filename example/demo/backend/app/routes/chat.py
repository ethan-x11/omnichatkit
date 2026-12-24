import asyncio
import json
import logging
import secrets
import time
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Header, HTTPException, Response
from fastapi.responses import StreamingResponse
from openai import APIStatusError, OpenAIError
from pydantic import BaseModel, Field

from app.agents.a2ui.catalog import OUTBOUND, action_response
from app.agents.orchestrator import workflow
from app.utils.llm_factory import Provider, client, discover

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api")
connections: dict[str, tuple[float, Provider]] = {}


class Message(BaseModel):
    role: Literal["user", "assistant", "tool"]
    content: str | None = Field(default=None, max_length=64000)


class Turn(BaseModel):
    runId: str = Field(min_length=1, max_length=256)
    threadId: str = Field(min_length=1, max_length=256)
    messages: list[Message] = Field(min_length=1, max_length=300)


class Action(BaseModel):
    envelope: dict
    metadata: dict | None = None


def expire():
    for key, (until, _) in list(connections.items()):
        if until < time.monotonic():
            connections.pop(key, None)


def provider_for(token):
    expire()
    if not token:
        return Provider.default()
    if token not in connections:
        raise HTTPException(401, "Reconnect your model")
    return connections[token][1]


async def models(provider):
    try:
        return await discover(provider)
    except (OpenAIError, OSError, ValueError) as exc:
        raise HTTPException(503, "Model discovery unavailable. Check the URL or enter a model manually.") from exc


@router.get("/health")
async def health(x_connection: str = Header("")):
    provider = provider_for(x_connection)
    ready = False
    if x_connection:
        ready = True
    elif provider.model:
        try:
            ready = provider.model in await discover(provider)
        except OpenAIError:
            logger.info("Model discovery unavailable")
    return {"status": "ok", "ready": ready, "model": provider.model}


@router.get("/models")
async def list_models(x_connection: str = Header("")):
    return {"data": [{"id": name} for name in await models(provider_for(x_connection))]}


@router.post("/providers/test")
async def test_provider(provider: Provider):
    return {"models": await models(provider)}


@router.post("/providers/connect")
async def connect(provider: Provider, x_connection: str = Header("")):
    if not provider.model:
        raise HTTPException(422, "Choose a model")
    try:
        async with client(provider, 30) as api:
            messages = [{"role": "user", "content": "Reply with OK."}]
            try:
                await api.chat.completions.create(model=provider.model, messages=messages, max_tokens=2)
            except APIStatusError as exc:
                if exc.status_code not in (400, 422):
                    raise
                await api.chat.completions.create(model=provider.model, messages=messages, max_completion_tokens=2)
    except (OpenAIError, ValueError, OSError) as exc:
        raise HTTPException(503, "Connection failed. Check the endpoint, model and key.") from exc
    expire()
    connections.pop(x_connection, None)
    if len(connections) >= 32:
        raise HTTPException(429, "Too many connections")
    token = secrets.token_urlsafe(32)
    connections[token] = (time.monotonic()+3600, provider)
    return {"token": token, "model": provider.model}


@router.delete("/providers/connect")
async def disconnect(x_connection: str = Header("")):
    connections.pop(x_connection, None)
    return Response(status_code=204)


@router.post("/a2ui/action")
async def handle_action(request: Action):
    if not OUTBOUND.is_valid(request.envelope):
        raise HTTPException(422, "Invalid A2UI 1.0 envelope")
    action = request.envelope.get("action")
    return action_response(action) if action else []


def sse(frame):
    return "data: " + json.dumps(frame, allow_nan=False) + "\n\n"


@router.post("/agent/orchestrator")
async def orchestrator(turn: Turn, x_connection: str = Header("")):
    provider = provider_for(x_connection)
    if not provider.model:
        raise HTTPException(503, "No model configured")
    if not turn.messages[-1].content or turn.messages[-1].role == "assistant":
        raise HTTPException(422, "Expected a user prompt or tool result")

    async def events():
        ids = {"threadId": turn.threadId, "runId": turn.runId}
        yield sse(dict(type="RUN_STARTED", **ids))
        message = None
        try:
            async with asyncio.timeout(120), client(provider) as api:
                state = {"api": api, "model": provider.model, "surface": "ui-"+uuid4().hex,
                         "messages": [m.model_dump() for m in turn.messages]}
                async for item in workflow.astream(state, stream_mode="custom"):
                    if isinstance(item, str):
                        if not message:
                            message = uuid4().hex
                            yield sse(dict(type="TEXT_MESSAGE_START", role="assistant", messageId=message))
                        yield sse(dict(type="TEXT_MESSAGE_CONTENT", messageId=message, delta=item))
                    else:
                        if message:
                            yield sse(dict(type="TEXT_MESSAGE_END", messageId=message))
                            message = None
                        yield sse(item)
                if message:
                    yield sse(dict(type="TEXT_MESSAGE_END", messageId=message))
            yield sse(dict(type="RUN_FINISHED", **ids))
        except Exception as exc:
            logger.error("Agent run failed (%s)", type(exc).__name__)
            yield sse(dict(type="RUN_ERROR", code="INFERENCE_FAILED",
                           message="The agent could not finish. Check the model and retry."))

    return StreamingResponse(events(), media_type="text/event-stream",
                             headers={"Cache-Control": "no-store", "X-Accel-Buffering": "no"})
