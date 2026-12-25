import json

from langchain_core.messages import AIMessage, SystemMessage, ToolMessage
from langchain_core.runnables import RunnableConfig

from app.agents.context import MAX_TURNS, WEATHER, ask, assignment, begin, call, current, request, text_of, turn
from app.agents.fallback import place
from app.agents.prompts.agent_prompts import WEATHER_AGENT_PROMPT
from app.agents.tools import get_weather_data

tools = [get_weather_data]


def report(result: str) -> str:
    data = json.loads(result)
    if "error" in data:
        return data["error"]
    return ("**{location}** · {temperature_c} °C / {temperature_f} °F · {description}\n\n"
            "Humidity {humidity_percent}% · Wind {wind_kmh} km/h\n\nSource: {source}").format(**data)


async def weather_agent(state, config: RunnableConfig):
    run = current(config)
    start, count = begin(state, WEATHER)
    results = [text_of(m) for m in state["messages"][start:] if isinstance(m, ToolMessage) and m.status != "error"]
    reply = None
    if run.tools and count < MAX_TURNS:
        reply = await ask(run, [SystemMessage(WEATHER_AGENT_PROMPT), *assignment(state, start)], tools, visible=False)
    if not (reply and reply.tool_calls):
        if not results:
            # The numbers must come from the tool, so look them up even if the model did not.
            instructions = text_of(assignment(state, start)[-1]) if count == 1 else ""
            city = place(request(state), instructions)
            reply = AIMessage("", tool_calls=[call("get_weather_data", loc=city)]) if city else AIMessage("Which place?")
        elif not (reply and text_of(reply)):
            reply = AIMessage(report(results[-1]))
    return turn(state, WEATHER, start, count, reply)
