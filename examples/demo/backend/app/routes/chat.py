import asyncio
import json
import logging
import re
from typing import Literal
from uuid import uuid4

from ag_ui.core import EventType, RunAgentInput, UserMessage
from fastapi import APIRouter, HTTPException, Request
from openai import OpenAIError
from pydantic import BaseModel, Field, ValidationError

from app.agents.a2ui.catalog import OUTBOUND, action_response
from app.agents.a2ui.surfaces import apply
from app.agents.actions import respond
from app.agents.orchestrator import orchestrator_agent
from app.services.session_service import store
from app.utils.llm_factory import Provider, discover

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api")


class Message(BaseModel):
    role: Literal["user", "assistant", "tool"]
    content: str | None = Field(default=None, max_length=64000)


class Turn(BaseModel):
    """The limits of this demo. The AG-UI endpoint checks the rest of the request."""
    runId: str = Field(min_length=1, max_length=256)
    threadId: str = Field(min_length=1, max_length=256)
    messages: list[Message] = Field(min_length=1, max_length=300)


class Action(BaseModel):
    envelope: dict
    metadata: dict | None = None


class Prompt(BaseModel):
    message: str = Field(min_length=1, max_length=64000, pattern=r"\S")


async def check_turn(request: Request):
    try:
        turn = Turn.model_validate(await request.json())
    except (ValidationError, ValueError):
        raise HTTPException(422, "Invalid request fields") from None
    if not turn.messages[-1].content or turn.messages[-1].role == "assistant":
        raise HTTPException(422, "Expected a user prompt or tool result")
    check_model()


def check_model():
    if not Provider.default().model:
        raise HTTPException(503, "No model configured")


@router.get("/health")
async def health():
    provider = Provider.default()
    ready = False
    if provider.model:
        try:
            ready = provider.model in await discover(provider)
        except OpenAIError:
            logger.info("Model discovery unavailable")
    return {"status": "ok", "ready": ready, "model": provider.model, "provider": provider.label}


@router.post("/a2ui/action")
async def handle_action(request: Action):
    if not OUTBOUND.is_valid(request.envelope) or len(json.dumps(request.envelope)) > 64000:
        raise HTTPException(422, "Invalid A2UI 1.0 envelope")
    action = request.envelope.get("action")
    if not action:
        return []
    id = action["surfaceId"]
    # The agent answers for interfaces it made itself. Samples and unsaved chats get a simulated answer.
    if id.startswith("ui-") and Provider.default().model and (session := await asyncio.to_thread(store().owner, id)):
        return await respond(action, session, await asyncio.to_thread(store().surface, id))
    return await asyncio.to_thread(simulate, action)


def simulate(action):
    replies = action_response(action)
    # Keep a saved chat in step with what the page shows.
    if surface := store().surface(action["surfaceId"]):
        for reply in replies:
            surface = apply(surface, reply)
        store().replace_surface(surface)
    return replies


@router.post("/chat")
async def chat(prompt: Prompt):
    """One plain answer from the same agents, without streaming or a saved chat."""
    check_model()
    turn = RunAgentInput(thread_id=uuid4().hex, run_id=uuid4().hex,
                         messages=[UserMessage(id=uuid4().hex, content=prompt.message)])
    text = ""
    async for event in orchestrator_agent.clone().run(turn):
        if event.type == EventType.RUN_ERROR:
            raise HTTPException(502, event.message)
        if event.type == EventType.TEXT_MESSAGE_START and text:
            text += "\n\n"
        if event.type == EventType.TEXT_MESSAGE_CONTENT:
            text += event.delta
    return {"response": re.sub(r"<think>.*?</think>", "", text, flags=re.S).strip()}
