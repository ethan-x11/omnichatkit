import logging

from langchain_core.messages import AIMessage
from langgraph.checkpoint.memory import InMemorySaver
from langgraph.graph import END, StateGraph
from langgraph.prebuilt import ToolNode

from app.agents.agui import DemoAgent
from app.agents.context import AGENTS, GENUI, MANAGER, WEATHER, OrchestratorState
from app.agents.genui_agent import genui_agent
from app.agents.manager_agent import all_tools, manager_agent
from app.agents.weather_agent import weather_agent

logger = logging.getLogger(__name__)


def explain_error(error: Exception) -> str:
    """The model reads this and can try again. Never repeat an unexpected error."""
    logger.warning("Tool call failed (%s)", type(error).__name__)
    return "The tool call failed. Send all arguments as valid JSON and try again."


def after_manager(state: OrchestratorState):
    """Our tools run here. A browser tool ends the run, and its result starts the next one."""
    calls = state["messages"][-1].tool_calls
    return "tools" if any(item["name"] == "agent_router" for item in calls) else END


def after_tools(state: OrchestratorState):
    """The manager's hand-over starts the first agent. Every other result goes back to its caller."""
    if state["sender"] == MANAGER and state["queue"] and state["queue"][0] in AGENTS:
        return state["queue"][0]
    return state["sender"]


def after_agent(state: OrchestratorState):
    last = state["messages"][-1]
    if isinstance(last, AIMessage) and last.tool_calls:
        return "tools"
    return state["queue"][0] if state["queue"] and state["queue"][0] in AGENTS else MANAGER


def create_orchestrator_workflow(checkpointer=None):
    builder = StateGraph(OrchestratorState)
    builder.add_node(MANAGER, manager_agent)
    builder.add_node("tools", ToolNode(all_tools, handle_tool_errors=explain_error))
    builder.set_entry_point(MANAGER)
    builder.add_conditional_edges(MANAGER, after_manager, ["tools", END])
    builder.add_conditional_edges("tools", after_tools, [MANAGER, *AGENTS])
    for name, agent in {WEATHER: weather_agent, GENUI: genui_agent}.items():
        builder.add_node(name, agent)
        builder.add_conditional_edges(name, after_agent, ["tools", MANAGER, *AGENTS])
    return builder.compile(checkpointer=checkpointer)


workflow = create_orchestrator_workflow()
orchestrator_agent = DemoAgent(
    name="orchestrator_agent",
    graph=create_orchestrator_workflow(InMemorySaver()),
    description="Main Orchestrator Workflow Agent",
    emit_raw_events=False,
)
