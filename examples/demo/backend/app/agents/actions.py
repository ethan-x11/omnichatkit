"""What happens when somebody uses a generated interface: the UI agent answers by changing it."""
import asyncio
import json
import logging
import re

from httpx import HTTPError
from langchain_core.messages import HumanMessage
from langgraph.graph import END, StateGraph
from langgraph.prebuilt import ToolNode
from openai import APIError

from app.agents.a2ui.surfaces import annotated, updated
from app.agents.context import GENUI, OrchestratorState, Run, text_of
from app.agents.genui_agent import describe, genui_agent, tools
from app.agents.orchestrator import explain_error
from app.agents.prompts.agent_prompts import ACTION_PROMPT
from app.services.session_service import store
from app.utils.llm_factory import Provider, chat_model

logger = logging.getLogger(__name__)
TIME_LIMIT = 180
SURFACE = "current_interface"
UNCHANGED = "The agent could not react to this. Try again."


def after_agent(state: OrchestratorState):
    return "tools" if state["messages"][-1].tool_calls else END


def create_action_workflow():
    builder = StateGraph(OrchestratorState)
    builder.add_node(GENUI, genui_agent)
    builder.add_node("tools", ToolNode(tools, handle_tool_errors=explain_error))
    builder.set_entry_point(GENUI)
    builder.add_conditional_edges(GENUI, after_agent, ["tools", END])
    builder.add_edge("tools", GENUI)
    return builder.compile()


action_workflow = create_action_workflow()


async def respond(action: dict, session: str, surface: dict) -> list[dict]:
    """Return the A2UI messages that answer the action."""
    id, answer = surface["surfaceId"], ""
    try:
        async with asyncio.timeout(TIME_LIMIT), chat_model(Provider.default(), TIME_LIMIT) as llm:
            run = Run(llm=llm, session=session, thinking=False, surfaces={id: surface}, names={SURFACE: id}, action=SURFACE)
            used = {key: action[key] for key in ("name", "sourceComponentId", "context", "userMessage") if key in action}
            task = ACTION_PROMPT.format(surface=SURFACE, action=json.dumps(used, ensure_ascii=False),
                                        content=json.dumps(describe(run, surface), ensure_ascii=False))
            state = {"messages": [HumanMessage(task)], "sender": "", "tools": [], "queue": [GENUI], "start": 0, "turns": 0}
            result = await action_workflow.ainvoke(state, {"configurable": {"run": run}, "recursion_limit": 40})
            if run.frames:
                return run.frames
            answer = re.sub(r"<think>.*?</think>", "", text_of(result["messages"][-1]), flags=re.S).strip()
    except (APIError, HTTPError, TimeoutError) as exc:
        logger.warning("Action failed (%s)", type(exc).__name__)
    # Every press needs a visible answer. Without a change, show what the agent said.
    frames = annotated(surface, answer[:400] or UNCHANGED)
    await asyncio.to_thread(store().save_surface, session, updated(surface, frames))
    return frames
