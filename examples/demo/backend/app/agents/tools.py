"""The tools of the manager and weather agents. The generative UI tools live next to their agent."""
import asyncio
import json
import logging
from typing import Annotated, Literal

import httpx
from langchain_core.tools import tool
from pydantic import BeforeValidator, Field

from app.core.config import get_settings

logger = logging.getLogger(__name__)
WMO_CODES = {
    0: "Clear sky", 1: "Mainly clear", 2: "Partly cloudy", 3: "Overcast", 45: "Fog", 48: "Freezing fog",
    51: "Light drizzle", 53: "Drizzle", 55: "Heavy drizzle", 56: "Light freezing drizzle", 57: "Freezing drizzle",
    61: "Light rain", 63: "Rain", 65: "Heavy rain", 66: "Light freezing rain", 67: "Freezing rain",
    71: "Light snow", 73: "Snow", 75: "Heavy snow", 77: "Snow grains", 80: "Light showers", 81: "Showers",
    82: "Violent showers", 85: "Light snow showers", 86: "Snow showers", 95: "Thunderstorm",
    96: "Thunderstorm with light hail", 99: "Thunderstorm with heavy hail",
}
# Small models often send one name instead of a list.
listed = BeforeValidator(lambda value: [value] if isinstance(value, str) else value)
Names = Annotated[list[str], listed]
Route = Annotated[list[Literal["weather-agent", "genui-agent"]], Field(min_length=1), listed]


@tool(parse_docstring=True)
def agent_router(route: Route, instructions: str = "") -> str:
    """Hand the request over to one or more domain agents. They work in the order given, and each one
    sees the results of the agents before it. Their results come back to you.

    Args:
        route: The agents to use, in order.
        instructions: What they need to do, with every detail that they need.
    """
    return "Handed over to " + ", then ".join(route) + "."


def fahrenheit(celsius):
    return round(celsius * 9 / 5 + 32, 1)


async def weather(place: str) -> dict:
    settings = get_settings()
    async with httpx.AsyncClient(timeout=6, trust_env=False) as http:
        async def read(url, **params):
            return (await http.get(url, params=params)).raise_for_status().json()
        found = (await read(settings.geocoding_url, name=place[:80], count=1)).get("results")
        if not found:
            return {"error": "No place with this name was found."}
        spot = found[0]
        data = await read(settings.weather_url, latitude=spot["latitude"], longitude=spot["longitude"],
                          current="temperature_2m,relative_humidity_2m,wind_speed_10m,weather_code",
                          daily="temperature_2m_max,temperature_2m_min,weather_code", forecast_days=3, timezone="auto")
    now, days = data["current"], data["daily"]
    return {
        "location": ", ".join(filter(None, (spot["name"], spot.get("country")))),
        "temperature_c": now["temperature_2m"], "temperature_f": fahrenheit(now["temperature_2m"]),
        "description": WMO_CODES.get(now["weather_code"], "Unknown"),
        "humidity_percent": now["relative_humidity_2m"], "wind_kmh": now["wind_speed_10m"],
        "forecast": [{"date": date, "high_c": high, "high_f": fahrenheit(high), "low_c": low, "low_f": fahrenheit(low),
                      "description": WMO_CODES.get(code, "Unknown")}
                     for date, high, low, code in zip(days["time"], days["temperature_2m_max"],
                                                      days["temperature_2m_min"], days["weather_code"])],
        "source": "Open-Meteo",
    }


@tool(parse_docstring=True)
async def get_weather_data(loc: str) -> str:
    """Get the current weather and a 3-day forecast for a place.

    Args:
        loc: The name of a city or town, for example "Austin".
    """
    try:
        async with asyncio.timeout(10):
            return json.dumps(await weather(loc), ensure_ascii=False)
    except (httpx.HTTPError, TimeoutError, KeyError, TypeError, ValueError) as exc:
        logger.warning("Weather lookup failed (%s)", type(exc).__name__)
        return json.dumps({"error": "The weather service is unavailable. Try again later."})
