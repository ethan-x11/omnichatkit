"""What one run shares between its agents and tools, and what each agent gets to read."""
import asyncio
from dataclasses import dataclass, field
from uuid import uuid4

from langchain_core.callbacks import adispatch_custom_event
from langchain_core.messages import AIMessage, HumanMessage, ToolMessage
from langchain_core.runnables import RunnableConfig
from langgraph.graph import MessagesState
from openai import APIStatusError

from app.services.session_service import store
from app.utils.llm_factory import ChatModel, with_thinking

MANAGER = "manager-agent"
WEATHER = "weather-agent"
GENUI = "genui-agent"
AGENTS = (WEATHER, GENUI)
# Turns one agent may take before it has to report back.
MAX_TURNS = 12
SEEN = "\n(The user already sees this interface. Answer in one short sentence, without HTML, code or its content.)"


class OrchestratorState(MessagesState):
    sender: str
    tools: list  # Tools that run in the browser. OmniChatKit sends them with each request.
    queue: list[str]  # Agents that the manager chose, in order
    start: int  # Where the current agent's own messages begin
    turns: int


@dataclass
class Run:
    llm: ChatModel
    session: str
    thinking: bool | None = None
    tools: bool = True  # Turned off when the model server refuses tools
    surfaces: dict[str, dict] = field(default_factory=dict)
    names: dict[str, str] = field(default_factory=dict)  # Short names that the model uses -> unique IDs
    drafts: dict[str, list] = field(default_factory=dict)  # Messages that wait for missing components
    missing: list[str] = field(default_factory=list)
    failures: int = 0
    drawn: int = 0
    stopped: bool = False  # The model server failed while an interface was being drawn
    action: str = ""  # The name of the surface that the user just clicked, if this run answers a click
    twin: str = ""  # An earlier surface that the agent drew again instead of changing it
    frames: list[dict] = field(default_factory=list)  # Everything sent to the page
    lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    async def load(self):
        self.surfaces = await asyncio.to_thread(store().surfaces, self.session)
        self.names = {f"interface_{number}": id for number, id in enumerate(self.surfaces, 1)}
        return self


def current(config: RunnableConfig) -> Run:
    return config["configurable"]["run"]


async def ask(run: Run, messages, tools=(), visible=True) -> AIMessage | None:
    """Take one model turn. None means that the model server refuses tools."""
    model = run.llm.bind_tools(tools) if tools else run.llm
    turns, options = with_thinking(run.llm, run.thinking, messages)
    config = {"metadata": {"emit-messages": visible}}
    try:
        return await model.ainvoke(turns, config, **options)
    except APIStatusError as exc:
        if exc.status_code not in (400, 422, 501):
            raise
        refused = exc
    if options:
        # The server may only refuse the thinking setting. Let the model decide.
        run.thinking = None
        return await ask(run, messages, tools, visible)
    if not tools:
        raise refused
    run.tools = False
    return None


async def say(text: str, **fields) -> AIMessage:
    """Show text that did not come from the model."""
    await adispatch_custom_event("manually_emit_message", {"message_id": uuid4().hex, "message": text})
    return AIMessage(text, **fields)


def call(name: str, **args) -> dict:
    return {"name": name, "args": args, "id": "call_"+uuid4().hex, "type": "tool_call"}


def text_of(message) -> str:
    return message.text.strip()


def request(state) -> str:
    """The user's latest message."""
    return next((text_of(m) for m in reversed(state["messages"]) if isinstance(m, HumanMessage)), "")


def conversation(messages):
    """The latest plain turns between the user and the assistant."""
    turns = [m for m in messages if isinstance(m, HumanMessage) or isinstance(m, AIMessage) and not m.name]
    return [type(m)(text_of(m)) for m in turns[-24:] if text_of(m)]


def notes(messages) -> list[str]:
    """What the agents reported since the manager last spoke."""
    found = []
    for message in reversed(messages):
        if isinstance(message, AIMessage) and message.name not in AGENTS:
            break
        if isinstance(message, AIMessage) and not message.tool_calls and text_of(message):
            found.insert(0, text_of(message))
    return found


def overview(messages):
    """The manager's own calls. Their results are the reports of the agents, not the work in between."""
    split = next(i for i in range(len(messages)-1, -1, -1) if isinstance(messages[i], HumanMessage))
    turns = conversation(messages[:split+1])
    own = set()
    for message in messages[split+1:]:
        if isinstance(message, AIMessage) and message.name in AGENTS:
            if not message.tool_calls and text_of(message):
                last = turns[-1]
                report = f"{last.content}\n\n{message.name}: {text_of(message)}" + (SEEN if message.name == GENUI else "")
                turns[-1] = last.model_copy(update={"content": report})
        elif isinstance(message, ToolMessage):
            if message.tool_call_id in own:
                turns.append(message)
        else:
            own.update(item["id"] for item in message.tool_calls)
            turns.append(message.model_copy(update={"name": None}))
    return turns


def assignment(state, start):
    """An agent reads the conversation, its task with earlier results, and its own work so far."""
    messages = state["messages"]
    turns = conversation(m for m in messages[:start] if m.name not in AGENTS and not getattr(m, "tool_calls", None))
    while turns and not isinstance(turns[-1], HumanMessage):
        turns.pop()
    router = next((item["args"] for m in reversed(messages[:start]) for item in getattr(m, "tool_calls", ())
                   if item["name"] == "agent_router"), {})
    results = [text_of(m) for m in messages[:start] if isinstance(m, ToolMessage) and m.name == "get_weather_data"]
    results += notes(messages[:start])
    prompt, instructions = request(state), router.get("instructions")
    task = "\n\n".join([prompt, *(["Task from the manager: " + instructions] if instructions not in (None, "", prompt) else []),
                        *(["Results so far:", *results] if results else [])])
    return [*turns[:-1], HumanMessage(task), *(m.model_copy(update={"name": None}) if isinstance(m, AIMessage) else m
                                               for m in messages[start:])]


def begin(state, agent) -> tuple[int, int]:
    """Return where this agent's own messages start, and which turn this is."""
    if state.get("sender") != agent:
        return len(state["messages"]), 1
    return state["start"], state["turns"] + 1


def turn(state, agent, start, count, message):
    """Record a turn. An agent that calls no tool is finished and leaves the queue."""
    message = message.model_copy(update={"name": agent})
    queue = state["queue"] if message.tool_calls else state["queue"][1:]
    return {"messages": [message], "sender": agent, "start": start, "turns": count, "queue": queue}
