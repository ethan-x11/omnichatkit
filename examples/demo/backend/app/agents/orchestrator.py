import json
from typing import Any, TypedDict
from uuid import uuid4

import httpx
from langgraph.config import get_stream_writer
from langgraph.graph import END, START, StateGraph

from app.agents.genui_agent import genui_agent
from app.agents.manager_agent import manager_agent
from app.agents.weather_agent import get_weather


class State(TypedDict, total=False):
    api: Any
    model: str
    surface: str
    messages: list[dict]
    prompt: str
    route: str
    thinking: bool | None


def tool(name, args):
    emit = get_stream_writer()
    call = uuid4().hex
    emit(dict(type="TOOL_CALL_START", toolCallId=call, toolCallName=name))
    emit(dict(type="TOOL_CALL_ARGS", toolCallId=call, delta=json.dumps(args)))
    emit(dict(type="TOOL_CALL_END", toolCallId=call))
    return call


async def weather(state):
    emit = get_stream_writer()
    call = tool("get_weather", {})
    try:
        result = await get_weather(state["prompt"])
    except (httpx.HTTPError, KeyError, ValueError):
        result = None
    emit(dict(type="TOOL_CALL_RESULT", toolCallId=call, content=json.dumps(result or {"error": "Unavailable"})))
    if result:
        emit("**{city}** · {temperature} °C\n\nHumidity {humidity}% · Wind {wind} km/h\n\nSource: Open-Meteo".format(**result))
    else:
        emit("Weather unavailable. Check the city name or try again later.")
    return {}


async def interface(state):
    emit = get_stream_writer()
    label, frames = await genui_agent(state)
    emit(label)
    for frame in frames:
        emit(dict(type="CUSTOM", name="a2ui", value=frame))
    return {}


def booking(state):
    tool("reserveSeats", {"seats": 2})
    return {}


def result(state):
    confirmed = json.loads(state["prompt"]).get("status") == "reserved"
    get_stream_writer()("Simulated reservation confirmed." if confirmed else "Reservation cancelled.")
    return {}


def create_workflow():
    graph = StateGraph(State)
    graph.add_node("manager", manager_agent)
    graph.add_edge(START, "manager")
    for name, node in {"weather": weather, "ui": interface,
                       "booking": booking, "result": result}.items():
        graph.add_node(name, node)
        graph.add_edge(name, END)
    graph.add_conditional_edges("manager", lambda s: s["route"], {
        "example": "ui", "ui": "ui", "weather": "weather", "booking": "booking",
        "result": "result", "done": END,
    })
    return graph.compile()


workflow = create_workflow()
