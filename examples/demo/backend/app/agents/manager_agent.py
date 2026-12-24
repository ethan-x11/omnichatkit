import json
import re

from langgraph.config import get_stream_writer
from openai import APIStatusError

from app.agents.a2ui.catalog import EXAMPLES
from app.agents.prompts.agent_prompts import MANAGER_AGENT_PROMPT
from app.agents.tools import AGENT_ROUTER
from app.utils.llm_factory import thought, with_thinking


async def manager_agent(state):
    """Explicit intent routes keep the guided flow available on text-only models."""
    last = state["messages"][-1]
    prompt = last.get("content", "").strip()
    text = prompt.lower()
    route = "answer"
    if last["role"] == "tool":
        route = "result"
    elif text.startswith("example: ") and text[9:] in EXAMPLES:
        route = "example"
    elif re.search(r"\b(reserve|book seats|reservation)\b", text):
        route = "booking"
    elif "weather" in text or "forecast" in text:
        route = "weather"
    elif re.search(r"\b(ui|form|dashboard|card|table|chart|gauge|interface|a2ui|widget|grid|visualize|graph)\b", text):
        route = "ui"
    if route == "answer":
        return await stream_or_route(state, prompt)
    return {"prompt": prompt, "route": route}


async def stream_or_route(state, prompt):
    emit = get_stream_writer()
    history = [{"role": m["role"], "content": m["content"]} for m in state["messages"][-24:]
               if m["role"] in ("assistant", "user") and m.get("content")]
    plain = [{"role": "system", "content": MANAGER_AGENT_PROMPT}, *history]
    messages, options = with_thinking(state, plain)
    # Some compatible servers reject the thinking setting or the tools parameter before sending a token.
    attempts = [(messages, {"tools": [AGENT_ROUTER], **options}), (plain, {"tools": [AGENT_ROUTER]}), (history, {})]
    if not options:
        attempts.pop(1)
    while True:
        turns, extra = attempts.pop(0)
        try:
            stream = await state["api"].chat.completions.create(
                model=state["model"], stream=True, messages=turns, **extra)
            break
        except APIStatusError as exc:
            if exc.status_code not in (400, 422, 501) or not attempts:
                raise
    name, arguments, thinking = "", "", False
    async with stream:
        async for chunk in stream:
            if not chunk.choices:
                continue
            delta = chunk.choices[0].delta
            # The chat folds text between these tags into a Thought.
            if idea := thought(delta):
                emit(idea if thinking else "<think>" + idea)
                thinking = True
            if thinking and (delta.content or delta.tool_calls):
                emit("</think>")
                thinking = False
            if delta.content:
                emit(delta.content)
            for call in delta.tool_calls or []:
                if call.index == 0 and call.function:
                    name += call.function.name or ""
                    arguments += call.function.arguments or ""
    if thinking:
        emit("</think>")
    if name == "agent_router":
        args = json.loads(arguments)
        if args.get("route") in ("weather", "booking", "ui"):
            if args["route"] == "weather" and isinstance(args.get("city"), str):
                prompt = "Weather in " + args["city"]
            return {"prompt": prompt, "route": args["route"]}
    return {"route": "done"}
