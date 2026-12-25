from copy import deepcopy

import pytest
from fastapi.testclient import TestClient
from jsonschema import ValidationError
from pydantic import ValidationError as SettingsError

from app.agents.a2ui.catalog import EXAMPLES, DASHBOARD, replay, validate
from app.agents.a2ui.surfaces import created, opening
from app.main import app
from app.routes import chat
from tests.conftest import provider


@pytest.mark.parametrize("slug", sorted(EXAMPLES))
def test_official_example(slug):
    original = EXAMPLES[slug]["messages"]
    copy = replay(original, "demo")
    assert copy[0]["createSurface"]["surfaceId"] == "demo"
    assert original[0]["createSurface"]["surfaceId"] != "demo"
    # A saved surface comes back as one valid message.
    validate([opening(created(copy))])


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


def test_local_boundaries(api):
    assert api.get("/api/health").json() == {"status": "ok", "ready": False, "model": "", "provider": "localhost:1234"}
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


def test_health_finds_the_model(model, api, monkeypatch):
    assert api.get("/api/health").json() == {"status": "ok", "ready": True, "model": "demo", "provider": "localhost:1234"}
    provider(monkeypatch, model="missing", name="Groq")
    assert api.get("/api/health").json() == {"status": "ok", "ready": False, "model": "missing", "provider": "Groq"}


def test_demo_action(api):
    action = {"name":"register","context":{"email":"hidden"},"surfaceId":"example",
              "sourceComponentId":"button","timestamp":"2025-01-01T12:00:00Z"}
    envelope = {"version":"1.0", "action":action}
    response = api.post("/api/a2ui/action", json={"envelope":envelope})
    assert response.json()[0]["updateComponents"]["surfaceId"] == "example"
    assert "hidden" not in response.text
    assert api.post("/api/a2ui/action", json={"envelope":{}}).status_code == 422
