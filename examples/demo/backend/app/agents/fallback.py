"""Keyword routes for models that refuse the tools, or ignore them although the request is clear."""
import re

from app.agents.context import GENUI, WEATHER, call

THINGS = r"ui|a2ui|interface|form|dashboard|card|table|chart|gauge|widget|grid|graph"
UI = re.compile(rf"\b(build|create|make|show|generate|design|draw|render|display|give|add|want|need)\b.*\b({THINGS})s?\b"
                r"|\bvisuali[sz]e\b", re.I | re.S)
FORECAST = re.compile(r"\b(weather|forecast)\b.*\b(in|for|at)\s+\w", re.I | re.S)
BOOKING = re.compile(r"\b(reserve|book)\b.*\bseats?\b|\breservation\b", re.I | re.S)
PLACE = re.compile(r"\b(?:in|for|at)\s+(.+?)(?=\s+(?:as|and|with|on|in|today|tonight|tomorrow|now|right|this|next)\b|[,.?!;:]|$)", re.I)


def route(prompt: str, browser_tools=()) -> list[dict]:
    """Return the tool call that a clear request needs, or nothing."""
    if BOOKING.search(prompt):
        return [call("reserveSeats", seats=2)] if "reserveSeats" in browser_tools else []
    agents = [agent for agent, pattern in ((WEATHER, FORECAST), (GENUI, UI)) if pattern.search(prompt)]
    return [call("agent_router", route=agents, instructions=prompt)] if agents else []


def place(*texts: str) -> str | None:
    return next((match[1][:80] for text in texts if (match := PLACE.search(text))), None)
