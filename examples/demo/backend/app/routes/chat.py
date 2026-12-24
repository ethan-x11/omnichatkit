import asyncio
import json
import logging
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, HTTPException
from fastapi.responses import StreamingResponse
from openai import OpenAIError
from pydantic import BaseModel, Field

from app.agents.a2ui.catalog import OUTBOUND, action_response
from app.agents.orchestrator import workflow
from app.utils.llm_factory import Provider, client, discover

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api")


class Message(BaseModel):
    role: Literal["user", "assistant", "tool"]
    content: str | None = Field(default=None, max_length=64000)


class Preferences(BaseModel):
    thinking: bool | None = None


class Turn(BaseModel):
    runId: str = Field(min_length=1, max_length=256)
    threadId: str = Field(min_length=1, max_length=256)
    messages: list[Message] = Field(min_length=1, max_length=300)
    forwardedProps: Preferences = Preferences()


class Action(BaseModel):
    envelope: dict
    metadata: dict | None = None


@router.get("/health")
async def health():
    provider = Provider.default()
    ready = False
    if provider.model:
        try:
            ready = provider.model in await discover(provider)
        except OpenAIError:
            logger.info("Model discovery unavailable")
    return {"status": "ok", "ready": ready, "model": provider.model}


@router.post("/a2ui/action")
async def handle_action(request: Action):
    if not OUTBOUND.is_valid(request.envelope):
        raise HTTPException(422, "Invalid A2UI 1.0 envelope")
    action = request.envelope.get("action")
    return action_response(action) if action else []


def sse(frame):
    return "data: " + json.dumps(frame, allow_nan=False) + "\n\n"


@router.post("/agent/orchestrator")
async def orchestrator(turn: Turn):
    provider = Provider.default()
    if not provider.model:
        raise HTTPException(503, "No model configured")
    if not turn.messages[-1].content or turn.messages[-1].role == "assistant":
        raise HTTPException(422, "Expected a user prompt or tool result")

    async def events():
        ids = {"threadId": turn.threadId, "runId": turn.runId}
        yield sse(dict(type="RUN_STARTED", **ids))
        message = None
        try:
            async with asyncio.timeout(300), client(provider, 300) as api:
                state = {"api": api, "model": provider.model, "surface": "ui-"+uuid4().hex,
                         "thinking": turn.forwardedProps.thinking,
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
