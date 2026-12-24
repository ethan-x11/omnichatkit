import json
from copy import deepcopy

import pytest
from fastapi.testclient import TestClient
from jsonschema import ValidationError
from pydantic import ValidationError as SettingsError

from app.agents.a2ui.catalog import EXAMPLES, DASHBOARD, replay, validate
from app.main import app
from app.routes import chat


@pytest.mark.parametrize("slug", sorted(EXAMPLES))
def test_official_example(slug):
    original = EXAMPLES[slug]["messages"]
    copy = replay(original, "demo")
    assert copy[0]["createSurface"]["surfaceId"] == "demo"
    assert original[0]["createSurface"]["surfaceId"] != "demo"


def test_custom_and_malformed():
    validate(DASHBOARD)
    bad = deepcopy(DASHBOARD)
    bad[0]["createSurface"]["components"][1]["data"][0]["value"] = "bad"
    with pytest.raises(ValidationError):
        validate(bad)
    with pytest.raises(ValidationError):
        validate([{"version": "v0.9", "createSurface": {"surfaceId": "test"}}])
    with pytest.raises(ValueError):
        validate([{"version": "1.0", "createSurface": {"surfaceId": "test", "components": [
            {"id": "root", "component": "Column", "children": ["root"]}]}}])


@pytest.fixture
def api(monkeypatch):
    monkeypatch.setattr(chat.Provider, "default", lambda: chat.Provider(url="http://localhost:1234/v1"))
    with TestClient(app) as client:
        yield client


def test_local_boundaries(api):
    assert api.get("/api/health").json() == {"status": "ok", "ready": False, "model": ""}
    assert api.get("/api/health", headers={"Origin":"https://example.org"}).status_code == 403
    assert api.post("/api/agent/orchestrator", json={}).status_code == 422
    turn = {"threadId":"a","runId":"b","messages":[{"role":"user","content":"Hi"}]}
    assert api.post("/api/agent/orchestrator", json=turn).status_code == 503


@pytest.mark.parametrize("url", ["file:///foo", "http://remote.example", "https://user:pass@remote.example"])
def test_unusable_address_stops_startup(url, monkeypatch):
    monkeypatch.setattr(chat.Provider, "default", lambda: chat.Provider(url=url, key="hidden"))
    with pytest.raises(SettingsError) as error, TestClient(app):
        pass
    assert "hidden" not in str(error.value)


def test_demo_action(api):
    action = {"name":"register","context":{"email":"hidden"},"surfaceId":"example",
              "sourceComponentId":"button","timestamp":"2025-01-01T12:00:00Z"}
    envelope = {"version":"1.0", "action":action}
    response = api.post("/api/a2ui/action", json={"envelope":envelope})
    assert response.json()[0]["updateComponents"]["surfaceId"] == "example"
    assert "hidden" not in response.text
    assert api.post("/api/a2ui/action", json={"envelope":{}}).status_code == 422


def test_configured_model(api, monkeypatch):
    # Use the real OpenAI client with a deterministic in-process HTTP transport.
    import httpx
    from app.utils import llm_factory
    factory = httpx.AsyncClient
    observed = []

    def handle(request):
        observed.append(request.url.path)
        if request.url.path.endswith("/models"):
            return httpx.Response(200,json={"object":"list","data":[{"id":"demo","object":"model"}]})
        body = json.loads(request.content)
        if body.get("stream"):
            prompt = body["messages"][-1]["content"]
            if prompt == "no tools" and "tools" in body:
                return httpx.Response(400, json={"error":{"message":"tools unsupported"}})
            if prompt == "make a seating request":
                delta = {"tool_calls":[{"index":0,"function":{
                    "name":"agent_router", "arguments":json.dumps({"route":"booking"})}}]}
                chunk = {"id":"x","object":"chat.completion.chunk","choices":[{"index":0,"delta":delta}]}
                return httpx.Response(200,headers={"content-type":"text/event-stream"},
                                      text="data: "+json.dumps(chunk)+"\n\ndata: [DONE]\n\n")
            if prompt == "timeout":
                raise httpx.ReadTimeout("model offline", request=request)
            return httpx.Response(200, headers={"content-type":"text/event-stream"},
                text='data: {"id":"x","object":"chat.completion.chunk","choices":[{"index":0,"delta":{"content":"Hi"}}]}\n\ndata: [DONE]\n\n')
        return httpx.Response(200,json={"id":"x","choices":[{"index":0,"message":{"role":"assistant","content":"invalid"}}]})

    monkeypatch.setattr(llm_factory, "AsyncClient", lambda **kw:factory(
        transport=httpx.MockTransport(handle), **kw))
    def configure(model):
        monkeypatch.setattr(chat.Provider, "default", lambda: chat.Provider(
            url="http://localhost:11434/v1", model=model, key="example-key"))

    configure("missing")
    assert api.get("/api/health").json() == {"status":"ok", "ready":False, "model":"missing"}
    configure("demo")
    assert api.get("/api/health").json() == {"status":"ok", "ready":True, "model":"demo"}

    def run(text):
        turn = {"threadId":"a","runId":"b","messages":[{"role":"user","content":text}]}
        response = api.post("/api/agent/orchestrator",json=turn)
        return [json.loads(line[6:]) for line in response.text.splitlines() if line]

    frames = run("Hello")
    assert frames[0]["type"] == "RUN_STARTED"
    assert frames[-1]["type"] == "RUN_FINISHED"
    assert frames[2]["delta"] == "Hi"
    assert run("no tools")[2]["delta"] == "Hi"
    assert run("make a seating request")[1]["toolCallName"] == "reserveSeats"
    assert run("timeout")[-1]["type"] == "RUN_ERROR"
    assert any(m["type"]=="CUSTOM" for m in run("Example: flight-status"))
    assert "Template fallback" in str(run("Build a dashboard"))
    assert run("Reserve two seats")[1]["toolCallName"]=="reserveSeats"
    assert "/v1/chat/completions" in observed


def test_thinking(api, monkeypatch):
    import httpx
    from app.utils import llm_factory
    factory = httpx.AsyncClient
    bodies = []

    def handle(request):
        body = json.loads(request.content)
        bodies.append(body)
        if body["model"] == "fixed" and "reasoning_effort" in body:
            return httpx.Response(400, json={"error":{"message":"unknown field"}})
        gemma = body["model"].startswith("gemma")
        on = body["messages"][0]["content"].startswith("<|think|>") if gemma else body.get("reasoning_effort") == "high"
        field = "reasoning" if gemma else "reasoning_content"
        if not body.get("stream"):
            message = {"role":"assistant", "content":"invalid", **({field:"Hmm"} if on else {})}
            return httpx.Response(200, json={"id":"x", "choices":[{"index":0, "message":message}]})
        deltas = [*([{field:"Hm"}, {field:"m"}] if on else []), {"content":"Hi"}]
        chunks = [{"id":"x", "object":"chat.completion.chunk", "choices":[{"index":0, "delta":d}]} for d in deltas]
        return httpx.Response(200, headers={"content-type":"text/event-stream"},
                              text="".join(f"data: {json.dumps(c)}\n\n" for c in chunks) + "data: [DONE]\n\n")

    monkeypatch.setattr(llm_factory, "AsyncClient", lambda **kw: factory(transport=httpx.MockTransport(handle), **kw))

    def run(model, text="Hello", url="http://localhost:1234/v1", **props):
        bodies.clear()
        monkeypatch.setattr(chat.Provider, "default", lambda: chat.Provider(url=url, model=model))
        turn = {"threadId":"a", "runId":"b", "messages":[{"role":"user","content":text}], "forwardedProps":props}
        response = api.post("/api/agent/orchestrator", json=turn)
        frames = [json.loads(line[6:]) for line in response.text.splitlines() if line]
        assert frames[-1]["type"] == "RUN_FINISHED"
        return "".join(f.get("delta", "") for f in frames), [b.get("reasoning_effort") for b in bodies]

    assert run("demo") == ("Hi", [None])
    assert run("demo", thinking=False) == ("Hi", ["none"])
    assert run("demo", thinking=True) == ("<think>Hmm</think>Hi", ["high"])
    assert run("google/gemma-4-e4b", thinking=False) == ("Hi", ["none"])
    assert run("gemma-4-e4b", thinking=True) == ("<think>Hmm</think>Hi", [None])
    for elsewhere in ("http://localhost:11434/v1", "https://api.example.com/v1"):
        assert run("gemma-4-e4b", url=elsewhere, thinking=True)[1] == ["high"]
    # Tools stay available when only the thinking setting is refused.
    assert run("fixed", thinking=True) == ("Hi", ["high", None])
    assert "tools" in bodies[-1]
    text, efforts = run("demo", "Build a dashboard", thinking=True)
    assert text.startswith("<think>Hmm</think>") and "Template fallback" in text
    assert efforts == ["high", "high"]
    assert run("fixed", "Build a dashboard", thinking=True)[1] == ["high", None, "high", None]
