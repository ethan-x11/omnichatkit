import json
from copy import deepcopy

import pytest
from fastapi.testclient import TestClient
from jsonschema import ValidationError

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
    assert api.get("/api/health").json()["ready"] is False
    assert api.get("/api/models", headers={"x-connection": "unknown"}).status_code == 401
    assert api.get("/api/models", headers={"Origin":"https://example.org"}).status_code == 403
    for url in ("file:///foo", "http://remote.example", "https://user:pass@remote.example"):
        response = api.post("/api/providers/connect", json={"url":url, "key":"hidden"})
        assert response.status_code == 422
        assert "hidden" not in response.text
    assert api.post("/api/agent/orchestrator", json={}).status_code == 422


def test_demo_action(api):
    action = {"name":"register","context":{"email":"hidden"},"surfaceId":"example",
              "sourceComponentId":"button","timestamp":"2025-01-01T12:00:00Z"}
    envelope = {"version":"1.0", "action":action}
    response = api.post("/api/a2ui/action", json={"envelope":envelope})
    assert response.json()[0]["updateComponents"]["surfaceId"] == "example"
    assert "hidden" not in response.text
    assert api.post("/api/a2ui/action", json={"envelope":{}}).status_code == 422


def test_provider_lifecycle(api, monkeypatch):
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
    provider = {"url":"http://localhost:11434/v1","model":"demo","key":"example-key"}
    assert api.post("/api/providers/test",json=provider).json()["models"] == ["demo"]
    session = api.post("/api/providers/connect",json=provider).json()
    assert "example-key" not in str(session)
    headers = {"x-connection":session["token"]}
    assert api.get("/api/health",headers=headers).json()["ready"]
    assert api.get("/api/models",headers=headers).json()["data"][0]["id"]=="demo"

    def run(text):
        turn = {"threadId":"a","runId":"b","messages":[{"role":"user","content":text}]}
        response = api.post("/api/agent/orchestrator",headers=headers,json=turn)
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
    assert api.delete("/api/providers/connect",headers=headers).status_code == 204
    assert api.get("/api/health",headers=headers).status_code == 401
