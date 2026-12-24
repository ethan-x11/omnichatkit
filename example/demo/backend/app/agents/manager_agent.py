import json
import re

from langgraph.config import get_stream_writer
from openai import APIStatusError

from app.agents.a2ui.catalog import EXAMPLES
from app.agents.prompts.agent_prompts import MANAGER_AGENT_PROMPT
from app.agents.tools import AGENT_ROUTER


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
    create = state["api"].chat.completions.create
    try:
        stream = await create(model=state["model"], stream=True, tools=[AGENT_ROUTER],
                              messages=[{"role": "system", "content": MANAGER_AGENT_PROMPT}, *history])
    except APIStatusError as exc:
        # Some compatible servers reject the tools parameter before sending a token.
        if exc.status_code not in (400, 422, 501):
            raise
        stream = await create(model=state["model"], stream=True, messages=history)
    name, arguments = "", ""
    async with stream:
        async for chunk in stream:
            if not chunk.choices:
                continue
            delta = chunk.choices[0].delta
            if delta.content:
                emit(delta.content)
            for call in delta.tool_calls or []:
                if call.index == 0 and call.function:
                    name += call.function.name or ""
                    arguments += call.function.arguments or ""
    if name == "agent_router":
        args = json.loads(arguments)
        if args.get("route") in ("weather", "booking", "ui"):
            if args["route"] == "weather" and isinstance(args.get("city"), str):
                prompt = "Weather in " + args["city"]
            return {"prompt": prompt, "route": args["route"]}
    return {"route": "done"}
