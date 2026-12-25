import json

from langchain_core.callbacks import adispatch_custom_event
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_core.runnables import RunnableConfig

from app.agents.a2ui.catalog import EXAMPLES
from app.agents.context import (MANAGER, OrchestratorState, ask, conversation, current, notes, overview,
                                request, say, text_of)
from app.agents.fallback import route
from app.agents.genui_agent import show, tools as genui_tools
from app.agents.prompts.agent_prompts import MANAGER_AGENT_PROMPT
from app.agents.tools import agent_router, get_weather_data

all_tools = [agent_router, get_weather_data, *genui_tools]
MAX_HANDOVERS = 4


def browser_tools(state) -> dict[str, dict]:
    """The tools that OmniChatKit runs in the page, without any that would shadow ours."""
    taken = {tool.name for tool in all_tools}
    return {tool["name"]: {"type": "function", "function": {k: tool[k] for k in ("name", "description", "parameters")}}
            for tool in (state.get("tools") or [])[:16] if tool["name"] not in taken}


def outcome(result: str) -> str:
    try:
        confirmed = json.loads(result).get("status") == "reserved"
    except (ValueError, AttributeError):
        confirmed = False
    return "Simulated reservation confirmed." if confirmed else "Reservation cancelled."


async def replay_example(run, slug) -> AIMessage:
    item = EXAMPLES[slug]
    reply = await say(item["name"])
    await show(run, item["messages"], sample=True)
    return reply


async def manager_agent(state: OrchestratorState, config: RunnableConfig):
    run, messages = current(config), state["messages"]
    last, prompt, browser = messages[-1], request(state), browser_tools(state)
    slug = prompt.lower().removeprefix("example: ")
    if isinstance(last, HumanMessage) and slug in EXAMPLES and slug != prompt.lower():
        return finish(await replay_example(run, slug))
    # Only a new request can need the safety net. Hold its first reply back until the model has decided.
    expected = route(prompt, browser) if isinstance(last, HumanMessage) else []
    reply = None
    if run.tools:
        handovers = sum(m.name == MANAGER for m in messages)
        tools = [*browser.values(), *([agent_router] if handovers < MAX_HANDOVERS else [])]
        reply = await ask(run, [SystemMessage(MANAGER_AGENT_PROMPT), *overview(messages)], tools, visible=not expected)
    if reply and reply.tool_calls:
        return finish(reply)
    if expected:
        reply = AIMessage("", tool_calls=expected)
        if expected[0]["name"] in browser:
            await adispatch_custom_event("manually_emit_tool_call", expected[0])
    elif not (reply and text_of(reply)):
        if reports := notes(messages):
            reply = await say("\n\n".join(reports))
        elif isinstance(last, ToolMessage):
            reply = await say(outcome(text_of(last)))
        elif not run.tools:
            # Some of these models refuse a system turn as well.
            reply = await ask(run, conversation(messages))
        else:
            reply = await say("The model sent an empty reply. Try again.")
    return finish(reply)


def finish(reply: AIMessage):
    """The page runs its own tools after this run. If both kinds were called, hand over first."""
    routed = [item for item in reply.tool_calls if item["name"] == "agent_router"]
    queue = []
    for item in routed:
        names = item["args"].get("route") or []
        queue += [names] if isinstance(names, str) else names
    reply = reply.model_copy(update={"name": MANAGER, **({"tool_calls": routed} if routed else {})})
    return {"messages": [reply], "sender": MANAGER, "queue": queue}
