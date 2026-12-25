import json

import httpx
import pytest
from fastapi.testclient import TestClient

from app.agents import tools
from app.main import app
from app.services import session_service
from app.utils import llm_factory

AUSTIN = {"location": "Austin, United States", "temperature_c": 20.0, "temperature_f": 68.0, "description": "Clear sky",
          "humidity_percent": 40, "wind_kmh": 9, "forecast": [], "source": "Open-Meteo"}


@pytest.fixture
def saved(tmp_path, monkeypatch):
    """Saved chats in a temporary file. Call it again to open the file like a new process."""
    def reopen():
        latest = session_service.SessionStore(tmp_path / "data/chats.sqlite3")
        for module in ("app.services.session_service", "app.agents.context", "app.agents.genui_agent", "app.agents.actions",
                       "app.routes.chat", "app.routes.sessions", "app.main"):
            monkeypatch.setattr(module + ".store", lambda: latest)
        return latest
    reopen()
    return reopen


def provider(monkeypatch, **fields):
    chosen = llm_factory.Provider(**{"url": "http://localhost:1234/v1", **fields})
    monkeypatch.setattr(llm_factory.Provider, "default", lambda: chosen)


@pytest.fixture
def api(monkeypatch, saved):
    provider(monkeypatch)
    with TestClient(app) as client:
        yield client


def sse(*deltas, finish=None):
    chunks = [{"id": "x", "object": "chat.completion.chunk", "choices": [{"index": 0, "delta": d}]} for d in deltas]
    chunks.append({"id": "x", "object": "chat.completion.chunk",
                   "choices": [{"index": 0, "delta": {}, "finish_reason": finish or "stop"}]})
    return httpx.Response(200, headers={"content-type": "text/event-stream"},
                          text="".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n")


def tool(name, _id="call_1", _index=0, **args):
    """A whole call in one piece, as Ollama sends it."""
    return {"tool_calls": [{"index": _index, "id": _id, "type": "function",
                            "function": {"name": name, "arguments": json.dumps(args)}}]}


class Model:
    """Plays one reply after another and remembers what it was asked."""

    def __init__(self):
        self.replies, self.seen = [], []

    def play(self, *replies):
        self.replies = [*replies]

    def handle(self, request):
        if request.url.path.endswith("/models"):
            return httpx.Response(200, json={"object": "list", "data": [{"id": "demo", "object": "model"}]})
        body = json.loads(request.content)
        self.seen.append(body)
        assert self.replies, "The agents asked the model once more than expected"
        reply = self.replies.pop(0)
        if callable(reply):
            reply = reply(body)
        if isinstance(reply, Exception):
            raise reply
        if isinstance(reply, httpx.Response):
            return reply
        return sse({"content": reply}) if isinstance(reply, str) else sse(*(reply if isinstance(reply, list) else [reply]))


@pytest.fixture
def model(api, monkeypatch):
    script, factory = Model(), httpx.AsyncClient
    monkeypatch.setattr(llm_factory, "AsyncClient",
                        lambda **options: factory(transport=httpx.MockTransport(script.handle), **options))
    provider(monkeypatch, model="demo", key="example-key")

    async def weather(place):
        script.place = place
        return AUSTIN
    monkeypatch.setattr(tools, "weather", weather)
    yield script
    assert not script.replies, "The agents asked the model less often than expected"


SEATS = {"name": "reserveSeats", "description": "Reserve seats",
         "parameters": {"type": "object", "properties": {"seats": {"type": "integer"}}, "required": ["seats"]}}


@pytest.fixture
def run(api):
    def send(*messages, thread="temporary", tools=(SEATS,), **props):
        turns = [{"id": str(i), **({"role": "user", "content": m} if isinstance(m, str) else m)}
                 for i, m in enumerate(messages)]
        response = api.post("/api/agent/orchestrator", json={
            "threadId": thread, "runId": "run", "messages": turns, "tools": [*tools], "context": [], "forwardedProps": props})
        assert response.status_code == 200, response.text
        frames = [json.loads(line[6:]) for line in response.text.splitlines() if line]
        assert frames[0]["type"] == "RUN_STARTED" and frames[0]["threadId"] == thread
        return frames
    return send


def text(frames):
    return "".join(f["delta"] for f in frames if f["type"] == "TEXT_MESSAGE_CONTENT")


def calls(frames):
    """Tool calls with their arguments, checked the way the browser checks them."""
    names, args, ended = {}, {}, []
    for f in frames:
        if f["type"] == "TOOL_CALL_START":
            assert f["toolCallId"] not in names
            names[f["toolCallId"]] = f["toolCallName"]
        if f["type"] == "TOOL_CALL_ARGS":
            args[f["toolCallId"]] = args.get(f["toolCallId"], "") + f["delta"]
        if f["type"] == "TOOL_CALL_END":
            ended.append(f["toolCallId"])
    assert sorted(names) == sorted(ended)
    return [(name, json.loads(args.get(id) or "{}")) for id, name in names.items()]


def ui(frames):
    return [f["value"] for f in frames if f["type"] == "CUSTOM"]
