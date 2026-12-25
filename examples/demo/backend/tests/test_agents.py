import asyncio
import json
import logging

import httpx
import pytest
from jsonschema import ValidationError

from app.agents import actions, agui, tools
from app.agents.a2ui.catalog import BASIC, CUSTOM, DASHBOARD, EXAMPLES, replay
from app.agents.a2ui.reference import COMPONENTS, WIDGETS
from app.agents.a2ui.repair import repair
from app.agents.a2ui.surfaces import shareable
from app.agents.context import MAX_TURNS
from app.agents.fallback import place, route
from app.agents.genui_agent import SYSTEM_PROMPT, as_messages, explain
from app.services.example_indexer import search
from app.utils.llm_factory import PROVIDERS, Provider
from tests.conftest import AUSTIN, calls, provider, sse, text, tool, ui

CARD = [{"version": "1.0", "createSurface": {"surfaceId": "card", "dataModel": {"city": "Austin"}, "components": [
    {"id": "root", "component": "Card", "child": "label"},
    {"id": "label", "component": "Text", "text": {"@path": "/city"}}]}}]


def system(body):
    return body["messages"][0]["content"]


def last(body):
    return body["messages"][-1]["content"]


def test_answers_directly(model, run):
    model.play([{"content": "Hel"}, {"content": "lo"}])
    frames = run("Hello")
    assert text(frames) == "Hello" and not calls(frames)
    assert [f["type"] for f in frames] == ["RUN_STARTED", "TEXT_MESSAGE_START", "TEXT_MESSAGE_CONTENT",
                                           "TEXT_MESSAGE_CONTENT", "TEXT_MESSAGE_END", "RUN_FINISHED"]
    asked = model.seen[0]
    assert "Orchestrator Manager" in system(asked)
    assert [t["function"]["name"] for t in asked["tools"]] == ["reserveSeats", "agent_router"]


def test_weather_agent_reports_to_the_manager(model, run):
    model.play(tool("agent_router", route=["weather-agent"], instructions="Weather in Austin"),
               [{"content": "Let me look."}, tool("get_weather_data", loc="Austin")],
               "20 °C (68 °F) in Austin", "It is 20 °C (68 °F) and clear.")
    frames = run("Is it warm in Austin?")
    assert calls(frames) == [("agent_router", {"route": ["weather-agent"], "instructions": "Weather in Austin"}),
                             ("get_weather_data", {"loc": "Austin"})]
    results = [f["content"] for f in frames if f["type"] == "TOOL_CALL_RESULT"]
    assert json.loads(results[1]) == AUSTIN
    # Only the manager talks to the user.
    assert text(frames) == "It is 20 °C (68 °F) and clear."
    assert "Weather Analyst" in system(model.seen[1]) and "Task from the manager: Weather in Austin" in last(model.seen[1])
    assert model.seen[2]["messages"][-1]["role"] == "tool"
    assert last(model.seen[3]).endswith("weather-agent: 20 °C (68 °F) in Austin")
    assert model.seen[3]["messages"][-1]["role"] == "tool"


def test_two_agents_work_in_order(model, run):
    model.play(tool("agent_router", route=["weather-agent", "genui-agent"], instructions="Weather card for Austin"),
               tool("get_weather_data", loc="Austin"), "It is 20 °C",
               tool("example_search", query="weather card"), tool("render_dynamic_ui", payload=CARD), "A weather card",
               "Here is your card.")
    frames = run("Show the weather in Austin as a card")
    assert [name for name, _ in calls(frames)] == ["agent_router", "get_weather_data", "example_search", "render_dynamic_ui"]
    # The interface agent works with the data of the weather agent.
    task = last(model.seen[3])
    assert "expert UI generator" in system(model.seen[3]) and '"temperature_c": 20.0' in task and "It is 20 °C" in task
    surface, = ui(frames)
    assert surface["createSurface"]["surfaceId"].startswith("ui-")
    assert text(frames) == "Here is your card."
    # Long lookups stay out of the page, but the model gets them.
    results = [f["content"] for f in frames if f["type"] == "TOOL_CALL_RESULT"]
    assert results[2] == "Done" and "createSurface" in last(model.seen[4])


def test_browser_tool_waits_for_the_user(model, run):
    model.play(tool("reserveSeats", seats=3), "Three seats are reserved in this simulation.")
    frames = run("Get me three places, please")
    (name, args), = calls(frames)
    assert (name, args) == ("reserveSeats", {"seats": 3}) and frames[-1]["type"] == "RUN_FINISHED"
    assert not any(f["type"] == "TOOL_CALL_RESULT" for f in frames)
    id = next(f["toolCallId"] for f in frames if f["type"] == "TOOL_CALL_START")
    made = {"role": "assistant", "toolCalls": [{"id": id, "type": "function",
                                                "function": {"name": name, "arguments": json.dumps(args)}}]}
    frames = run("Get me three places, please", made,
                 {"role": "tool", "toolCallId": id, "content": '{"status":"reserved","seats":3}'})
    assert text(frames) == "Three seats are reserved in this simulation."
    assert [m["role"] for m in model.seen[1]["messages"]] == ["system", "user", "assistant", "tool"]


def chat_session(api):
    return api.post("/api/sessions", headers={"Idempotency-Key": "key"}, json={
        "title": "Test", "createdAtMs": 1, "updatedAtMs": 1}).json()["id"]


def test_updates_an_earlier_surface(model, run, api):
    id = chat_session(api)
    model.play(tool("agent_router", route=["genui-agent"]), tool("render_dynamic_ui", payload=CARD), "Done", "Here.")
    surface, = ui(run("Make a card", thread=id))
    name = surface["createSurface"]["surfaceId"]
    change = [{"version": "1.0", "updateDataModel": {"surfaceId": name, "path": "/city", "value": "Oslo"}}]
    # Models copy a short name more reliably than a long ID.
    short = [{"updateDataModel": {"surfaceId": "interface_1", "path": "/city", "value": "Oslo"}}]
    model.play(tool("agent_router", route=["genui-agent"]),
               lambda body: tool("get_a2ui_history") if "and never `createSurface`.\n\n- interface_1: Card, Text\n" in system(body) else "not listed",
               lambda body: tool("render_dynamic_ui", payload=short if "interface_1" in last(body) else []), "Done", "Changed.")
    assert ui(run("Make a card", {"role": "assistant", "content": "Here."}, "Now for Oslo", thread=id)) == change
    stored, = api.get("/api/sessions/"+id).json()["surfaces"]
    assert stored["dataModel"] == {"city": "Oslo"} and stored["surfaceId"] == name

    # Another chat can neither see nor change it.
    model.play(tool("agent_router", route=["genui-agent"]), tool("get_a2ui_history"),
               lambda body: tool("render_dynamic_ui", payload=change) if last(body) == "[]" else "leak",
               lambda body: tool("render_dynamic_ui", payload=CARD) if "Unknown surfaceId" in last(body) else "leak",
               "Done", "Here.")
    frames = ui(run("Now for Oslo", thread="temporary"))
    assert [f["createSurface"]["surfaceId"] != name for f in frames] == [True]
    assert api.get("/api/sessions/"+id).json()["surfaces"] == [stored]


def member(name):
    return [{"createSurface": {"surfaceId": "team", "components": [
        {"id": "root", "component": "Card", "child": "list"}, {"id": "list", "component": "Column", "children": ["title", "name"]},
        {"id": "title", "component": "Text", "text": "Team"}, {"id": "name", "component": "Text", "text": name}]}}]


def test_changes_a_surface_instead_of_adding_a_twin(model, run, api):
    id = chat_session(api)
    model.play(tool("agent_router", route=["genui-agent"]), tool("render_dynamic_ui", payload=member("Ada")), "Done", "Here.")
    name = ui(run("Make a card", thread=id))[0]["createSurface"]["surfaceId"]
    again, change = tool("render_dynamic_ui", payload=member("Noor")), [{"id": "name", "component": "Text", "text": "Noor"}]
    expected = [{"version": "1.0", "updateComponents": {"surfaceId": name, "components": change}}]
    model.play(tool("agent_router", route=["genui-agent"]), again,
               tool("render_dynamic_ui", payload={"updateComponents": {"surfaceId": "interface_1", "components": change}}), "Done", "Changed.")
    assert ui(run("Now show Noor on the card", thread=id)) == expected
    assert "looks like interface_1" in last(model.seen[-3])
    # A model that stops at the hint gets the question again as text.
    model.play(tool("agent_router", route=["genui-agent"]), again, "Changed it.", json.dumps(change), "Changed.")
    assert ui(run("Now show Noor on the card", thread=id)) == expected
    # A second try means that the user really wants another one.
    model.play(tool("agent_router", route=["genui-agent"]), again, again, "Done", "Here.")
    assert "createSurface" in ui(run("Show another card for Noor", thread=id))[0]


def test_surface_in_several_messages(model, run):
    create = {"version": "1.0", "createSurface": {"surfaceId": "a"}}
    parts = {"version": "1.0", "updateComponents": {"surfaceId": "a", "components": [
        {"id": "root", "component": "Text", "text": {"@path": "/x"}}]}}
    data = {"version": "1.0", "updateDataModel": {"surfaceId": "a", "value": {"x": "Hi"}}}
    model.play(tool("agent_router", route=["genui-agent"]),
               [tool("render_dynamic_ui", "a", 0, payload=create), tool("render_dynamic_ui", "b", 1, payload=[parts]),
                tool("render_dynamic_ui", "c", 2, payload=json.dumps(data))],
               tool("render_dynamic_ui", payload=create), "Done", "Here.")
    frames = run("Draw it")
    assert [next(op for op in f if op != "version") for f in ui(frames)] == ["createSurface", "updateComponents", "updateDataModel"]
    assert len({next(v for k, v in f.items() if k != "version")["surfaceId"] for f in ui(frames)}) == 1
    # A second createSurface for the same surface would stop the reply in the browser.
    assert "already on the screen" in last(model.seen[3])


def test_invalid_interface_ends_in_a_template(model, run):
    bad = [{"version": "1.0", "createSurface": {"surfaceId": "a", "components": [{"id": "root", "component": "Nope"}]}}]
    model.play(tool("agent_router", route=["genui-agent"]), tool("render_dynamic_ui", payload=bad),
               {"tool_calls": [{"index": 0, "id": "x", "function": {"name": "render_dynamic_ui", "arguments": '{"payload": ['}}]},
               "no json", "not json either", "Here is a dashboard.")
    frames = run("Build a dashboard")
    assert "Nope" in last(model.seen[2])
    assert text(frames).startswith("Template fallback · The model returned invalid UI.")
    assert ui(frames)[0]["createSurface"]["surfaceId"].startswith("sample-")
    assert frames[-1]["type"] == "RUN_FINISHED"


def test_repairs_what_small_models_write(model, run):
    """Nested components, guessed catalogs and missing fields, as Gemma 4 E4B sends them."""
    loose = [{"createSurface": {"catalogId": "https://example.com/basic.json", "components": [
        {"id": "root", "component": "Column", "children": [
            {"id": "title", "component": "Text", "text": "Support", "variant": "header"},
            {"component": "Card", "child": {"component": "PieChart", "title": "Tickets", "data": [{"label": "Open", "value": 2}]}},
            {"id": "new", "component": "Button", "text": "New ticket", "action": {"event": {"name": "open", "context": "Support"}}}]}]}}]
    model.play(tool("agent_router", route=["genui-agent"]), tool("render_dynamic_ui", payload=loose), "Done.", "Here you go.")
    frames = run("Build a dashboard")
    assert text(frames) == "Here you go."
    parts = {c["component"]: c for c in ui(frames)[0]["createSurface"]["components"] if c.get("text") != "New ticket"}
    assert parts["Column"]["children"] == ["title", parts["Card"]["id"], "new"]
    assert parts["Card"]["child"] == parts["PieChart"]["id"] and "analytics" in parts["PieChart"]["@catalogId"]
    assert parts["Text"] == {"id": "title", "component": "Text", "text": "### Support"} and parts["Button"]["action"] == {"event": {"name": "open"}}


@pytest.mark.parametrize("payload", [
    [{"id": "root", "component": "Card", "children": [{"component": "Text", "text": "A"}, {"component": "Text", "text": "B"}]}],
    {"components": [{"id": "root", "component": "Card", "child": [{"component": "Text", "text": "A"}, {"component": "Text", "text": "B"}]}]},
    [{"component": "createSurface", "payload": {"surfaceId": "x"}}, {"component": "updateComponents", "payload": {"surfaceId": "x",
        "components": [{"id": "root", "component": "Card", "child": [{"component": "Text", "text": "A"}, {"component": "Text", "text": "B"}]}]}}],
    [{"updateComponents": {"components": [{"id": "root", "component": "Row", "children": [
        {"component": "Text", "text": "A"}, {"component": "Text", "text": "B"}]}]}, "createSurface": {"surfaceId": "x"}}],
    '{"createSurface": {"components": [{"id": "root", "component": "Row", "children": ["a", "b"]}, '
    '{"id": "a", "component": "Text", "text": "A"}, {"id": "b", "component": "Text", "text": "B"',
])
def test_reads_incomplete_messages(payload):
    """Components without a message, cards with several children, and text that was cut off."""
    parts = [c for message in replay(as_messages(payload), "a") for op in message.values() if "components" in op for c in op["components"]]
    assert [c["text"] for c in parts if c["component"] == "Text"] == ["A", "B"]


@pytest.mark.parametrize("message", [
    {"surfaceId": "a", "updateComponents": {"components": [{"id": "x", "component": "Text", "text": None}]}},
    {"updateComponents": {"surfaceId": "a", "a": "a", "components": [{"id": "x", "component": "Text"}]}},
    {"updateComponents": {"a": {"components": [{"id": "x", "component": "Text"}]}}},
])
def test_finds_misplaced_fields(message):
    assert as_messages(message) == [{"version": "1.0", "updateComponents": {
        "surfaceId": "a", "components": [{"id": "x", "component": "Text", "text": ""}]}}]


def test_names_the_place_of_a_problem():
    with pytest.raises(ValidationError) as error:
        replay([{"version": "1.0", "createSurface": {"components": "none"}}], "a")
    assert explain(error.value).startswith("createSurface/components")


def test_connects_loose_controls():
    """A filter with a fixed value and a button without an action would do nothing."""
    parts = [{"id": "root", "component": "Column", "children": [
        {"id": "channel", "component": "ChoicePicker", "options": [{"label": "All", "value": "all"}], "value": "all"},
        {"id": "name", "component": "TextField", "label": "Name"}, {"id": "refresh", "component": "Button", "text": "Refresh"}]}]
    (message, *_), = [replay(as_messages(parts), "a")]
    made = {c["id"]: c for c in message["createSurface"]["components"]}
    assert made["channel"]["value"] == {"@path": "/inputs/channel"} and made["refresh"]["action"] == {"event": {"name": "refresh"}}
    assert message["createSurface"]["dataModel"] == {"inputs": {"channel": ["all"], "name": ""}}
    more, data, change = as_messages([{"updateComponents": {"surfaceId": "a", "dataModel": {"city": "Oslo"}, "components": [
        {"id": "agree", "component": "CheckBox", "label": "Agree", "value": True}]}}])
    assert more["updateDataModel"] == {"surfaceId": "a", "path": "/city", "value": "Oslo"}
    assert data == {"version": "1.0", "updateDataModel": {"surfaceId": "a", "path": "/inputs/agree", "value": True}}
    assert change["updateComponents"]["components"][0]["value"] == {"@path": "/inputs/agree"}


ROOT = '{"id": "root", "component": "Column", "children": ["name"]}'
NAME = '{"id": "name", "component": "TextField", "label": "Name", "value": {"@path": "/name"}}'
DATA = '"dataModel": {"name": "Ada"}'


@pytest.mark.parametrize("text", [
    # A bracket is missing after the first message.
    f'[{{"version": "1.0", "createSurface": {{"surfaceId": "a", "components": [{ROOT}], {DATA}}}, '
    f'{{"version": "1.0", "updateComponents": {{"surfaceId": "a", "components": [{NAME}]}}}}]',
    # There is one too many before the data.
    f'[{{"version": "1.0", "createSurface": {{"surfaceId": "a", "components": [{ROOT}, {NAME}]}}], {DATA}}}}}]',
    # A component is not closed.
    f'[{{"createSurface": {{"surfaceId": "a", "components": [{NAME[:-1]}, {ROOT}], {DATA}}}}}]',
    # The last component closes twice, and all messages share one object.
    f'{{"createSurface": {{"surfaceId": "a"}}, "updateComponents": {{"surfaceId": "a", "components": [{ROOT}, {NAME}}}]}}, '
    f'"updateDataModel": {{"surfaceId": "a", {DATA}}}}}',
])
def test_miscounted_brackets_lose_nothing(text):
    parts, data = {}, {}
    for message in replay(as_messages(text), "a"):
        body = next(message[op] for op in ("createSurface", "updateComponents", "updateDataModel") if op in message)
        parts.update({item["id"]: item for item in body.get("components", [])})
        data = data or body.get("dataModel") or body.get("value")
    assert parts == {"root": json.loads(ROOT), "name": json.loads(NAME)} and data == {"name": "Ada"}


def test_an_open_list_keeps_what_follows():
    row = '{"id": "root", "component": "Column", "children": [{"id": "row", "component": "Row", "children": ["name", "note"}, '
    note = '{"id": "note", "component": "Text", "text": "Say \\"hi\\", {then} [wait]"}'
    text = f'{{"createSurface": {{"surfaceId": "a", "components": [{row}{NAME}, {note}'
    message, = replay(as_messages(text), "a")
    parts = {item["id"]: item for item in message["createSurface"]["components"]}
    assert parts["row"]["children"] == ["name", "note"] and parts["name"] == json.loads(NAME)
    assert parts["note"]["text"] == 'Say "hi", {then} [wait]'


def test_repair_corrects_small_slips():
    [surface, data] = as_messages([
        {"createSurface": {"surfaceId": "a", "components": [
            {"id": "root", "component": "Column", "weight": "medium", "children": [{"path": "/items", "componentId": "row"}]},
            {"id": "row", "component": "Icon", "name": "calendar"}]}},
        {"updateDataModel": {"surfaceId": "a", "dataModel": {"items": [1]}}}])
    root, icon = surface["createSurface"]["components"]
    assert root == {"id": "root", "component": "Column", "children": {"path": "/items", "componentId": "row"}}
    assert icon["name"] == "calendarToday"
    assert data["updateDataModel"] == {"surfaceId": "a", "value": {"items": [1]}}
    # Plain text would show the placeholder itself.
    greeting, = as_messages([{"id": "root", "component": "Text", "variant": "h2", "text": "Hi ${/name}"}])
    assert greeting["createSurface"]["components"][0]["text"] == {"@call": "formatString", "args": {"value": "## Hi ${/name}"}}
    replay([greeting], "a")
    # The browser stops a reply on a repeated ID and on a relative path.
    word = {"id": "word", "component": "Text"}
    [message, change] = as_messages([{"createSurface": {"components": [
        {"id": "root", "component": "Row", "children": ["old"]},
        {"id": "root", "component": "Row", "children": [{**word, "text": "Yes"}, {**word, "text": "No"}]}]}},
        {"updateDataModel": {"path": "city", "value": "Oslo"}}])
    parts = {item["id"]: item for item in message["createSurface"]["components"]}
    assert [parts[id]["text"] for id in parts["root"]["children"]] == ["Yes", "No"] and len(parts) == 3
    assert change["updateDataModel"]["path"] == "/city"
    with pytest.raises(ValueError, match="once per message"):
        replay([{"version": "1.0", "createSurface": {"surfaceId": "a", "components": [{**word, "id": "root", "text": "a"}]*2}}], "a")
    with pytest.raises(Exception) as error:
        replay(as_messages([{"id": "root", "component": "CheckBox"}]), "a")
    assert explain(error.value) == "root: 'label' is a required property"


def test_messages_between_tags_are_drawn_too(model, run):
    first = '[{"version": "1.0", "createSurface": {"surfaceId": "a", "components": [{"id": "root", "component": "Card", "child": "t"}]}}]'
    second = '[{"version": "1.0", "updateComponents": {"surfaceId": "a", "components": [{"id": "t", "component": "Text", "text": "Hi"}]}}]'
    model.play(tool("agent_router", route=["genui-agent"]),
               f"Here it is.\n<a2ui-json>{first}</a2ui-json>\nAnd more.\n<a2ui-json>\n{second}\n</a2ui-json>\nDone.", "Here is the card.")
    frames = run("Draw a card")
    assert len(ui(frames)) == 2 and len(model.seen) == 3
    assert "a2ui-json" not in text(frames)


def test_a_surface_can_arrive_in_steps(model, run):
    root = {"id": "root", "component": "Column", "children": ["title", "send"]}
    title = {"id": "title", "component": "Text", "text": "Contact"}
    send = [{"id": "send", "component": "Button", "child": "label", "action": {"event": {"name": "send"}}},
            {"id": "label", "component": "Text", "text": "Send"}]
    model.play(tool("agent_router", route=["genui-agent"]),
               tool("render_dynamic_ui", payload=[{"createSurface": {"surfaceId": "a", "components": [root]}}]),
               tool("render_dynamic_ui", payload=[{"updateComponents": {"surfaceId": "a", "components": [title]}}]),
               tool("render_dynamic_ui", payload=send), "Done", "Here is the form.")
    frames = run("Draw a form")
    assert "missing: title, send." in last(model.seen[2]) and "missing: send." in last(model.seen[3])
    # The browser gets it once it is complete, and in one go.
    assert [next(op for op in f if op != "version") for f in ui(frames)] == ["createSurface", "updateComponents", "updateComponents"]
    assert "Template" not in text(frames) and len(model.seen) == 6


def test_an_unfinished_surface_does_not_count_as_drawn(model, run):
    half = tool("render_dynamic_ui", payload=[{"createSurface": {"surfaceId": "a", "components": [
        {"id": "root", "component": "Card", "child": "body"}]}}])
    model.play(tool("agent_router", route=["genui-agent"]), half, half, half, '[{"createSurface": {"surfaceId": "a"}}]',
               "nothing", "Here is a dashboard.")
    assert text(run("Build a dashboard")).startswith("Template fallback")


def test_prompt_names_the_whole_catalog():
    for name in (*BASIC["components"], *BASIC["functions"]):
        assert f'"{name}":{{"type":"object"' in SYSTEM_PROMPT
    assert WIDGETS in SYSTEM_PROMPT and all(f"- {name} {{" in WIDGETS for name in CUSTOM["components"])
    assert SYSTEM_PROMPT.startswith("You are an expert UI generator.") and "specification/v1_0/agent_to_renderer.json" in SYSTEM_PROMPT
    # The fallback has to fit into the few thousand tokens that local servers often start with.
    assert "- Button { child: ID, variant?: default|primary|borderless, action: action }" in COMPONENTS
    assert len(COMPONENTS + WIDGETS) < 3000


def test_repair_leaves_the_rest_alone():
    for messages in (DASHBOARD, *(example["messages"] for example in EXAMPLES.values())):
        assert repair(messages) == messages
    # This one hides what people type. Guessing would show it.
    secret = [{"createSurface": {"components": [{"id": "root", "component": "TextField", "label": "PIN", "variant": "password"}]}}]
    with pytest.raises(Exception, match="password"):
        replay(repair(secret), "a")
    for wrong, reason in (({"child": "gone"}, "These components are missing: gone"), ({"child": "root"}, "root contains itself")):
        with pytest.raises(ValueError, match=reason):
            replay(repair([{"createSurface": {"components": [{"id": "root", "component": "Card", **wrong}]}}]), "a")


def failing(request):
    """LM Studio reports a problem in the middle of a reply that began well."""
    return httpx.Response(200, headers={"content-type": "text/event-stream"},
                          text='data: {"error": {"message": "Model unloaded for example-key"}}\n\n')


def test_server_stops_while_drawing(model, run, caplog):
    model.play(tool("agent_router", route=["genui-agent"]), failing, failing, "Here is a sample.")
    frames = run("Build a dashboard")
    assert text(frames) == "Template fallback · The model server stopped too early.Here is a sample."
    assert ui(frames) and frames[-1]["type"] == "RUN_FINISHED"
    # An interface that is already on the screen needs no template.
    model.play(tool("agent_router", route=["genui-agent"]), tool("render_dynamic_ui", payload=CARD), failing, "Here is a card.")
    frames = run("Build a card")
    assert text(frames) == "Here is a card." and len(ui(frames)) == 1
    # A server that fails on tool calls can still send plain text.
    model.play(tool("agent_router", route=["genui-agent"]), failing, json.dumps(CARD), "Here is a card.")
    assert text(run("Build a card")) == "Here is a card."
    # Without tools the agent asks for text. That can stop as well.
    model.play(httpx.Response(400, json={"error": {"message": "no tools"}}), failing)
    assert text(run("Build a dashboard")).startswith("Template fallback · The model server stopped")
    assert "example-key" not in caplog.text and "example-key" not in json.dumps(frames)


def test_unreadable_tool_call_is_repeated(model, run):
    """LM Studio announces a call and then fails, because it cannot read the arguments."""
    begun = sse(tool("render_dynamic_ui") | {"content": None}).text.split("\n\n")[0] + "\n\n" + failing(None).text
    model.play(tool("agent_router", route=["genui-agent"]), httpx.Response(200, headers={"content-type": "text/event-stream"}, text=begun),
               tool("render_dynamic_ui", payload=CARD), "Done", [{"content": "Here"}, {"content": " you"}, {"content": " go."}])
    frames = run("Build a card")
    assert "valid JSON" in last(model.seen[2]) and len(ui(frames)) == 1
    # The endpoint used to swallow the first word that followed such a call.
    assert text(frames) == "Here you go."
    assert [name for name, _ in calls(frames)] == ["agent_router", "render_dynamic_ui", "render_dynamic_ui"]


def test_deletes_a_surface(model, run, api):
    id = chat_session(api)
    model.play(tool("agent_router", route=["genui-agent"]), tool("render_dynamic_ui", payload=CARD), "Done", "Here.")
    name = ui(run("Make a card", thread=id))[0]["createSurface"]["surfaceId"]
    remove = lambda surface: tool("render_dynamic_ui", payload=[{"deleteSurface": {"surfaceId": surface}}])
    model.play(tool("agent_router", route=["genui-agent"]), remove("another"), remove("interface_1"), "Done", "It is gone.")
    frames = run("Remove the card", thread=id)
    assert ui(frames) == [{"version": "1.0", "deleteSurface": {"surfaceId": name}}] and text(frames) == "It is gone."
    assert "get_a2ui_history" in last(model.seen[-3]) and not api.get("/api/sessions/"+id).json()["surfaces"]


FORM = [{"createSurface": {"dataModel": {"email": ""}, "components": [
    {"id": "root", "component": "Column", "children": ["email", "send"]},
    {"id": "email", "component": "TextField", "label": "Email", "value": {"@path": "/email"}},
    {"id": "send", "component": "Button", "text": "Send", "action": {"event": {"name": "send", "context": {"email": {"@path": "/email"}}}}}]}}]


@pytest.fixture
def press(model, run, api):
    """Let the agent make a form in a saved chat, and press its button."""
    chat = chat_session(api)
    model.play(tool("agent_router", route=["genui-agent"]), tool("render_dynamic_ui", payload=FORM), "Done", "Here.")
    surface = ui(run("Make a form", thread=chat))[0]["createSurface"]["surfaceId"]

    def send(*replies, id=surface, thread=chat):
        model.play(*replies)
        action = {"name": "send", "surfaceId": id, "sourceComponentId": "send", "context": {"email": "ada@example.org"},
                  "timestamp": "2026-01-01T12:00:00Z"}
        response = api.post("/api/a2ui/action", json={"envelope": {"version": "1.0", "action": action}, "metadata": {"threadId": thread}})
        assert response.status_code == 200
        return response.json()
    send.chat, send.surface = chat, surface
    send.stored = lambda: api.get("/api/sessions/"+chat).json()["surfaces"][0]
    return send


def test_agent_answers_a_button(model, press):
    thanks = [{"id": "send", "component": "Text", "text": "Thanks, ada@example.org"}]
    wrong = [{"id": "send", "component": "Button"}]
    # Creating the surface again means changing it.
    again = [{"createSurface": {"surfaceId": "current_interface", "components": thanks}}]
    reply = press(tool("render_dynamic_ui", payload=wrong), tool("render_dynamic_ui", payload=again), "I thanked them.")
    assert reply == [{"version": "1.0", "updateComponents": {"surfaceId": press.surface, "components": thanks}}]
    assert "ada@example.org" in model.seen[-3]["messages"][1]["content"] and "'child' is a required property" in last(model.seen[-2])
    assert press.stored()["componentsById"]["send"] == thanks[0]


def test_agent_answers_in_plain_text(model, press):
    """Some models write good messages but poor tool calls."""
    done = [{"id": "send", "component": "Text", "text": "Done"}]
    reply = press("Let me do that.", json.dumps([{"updateComponents": {"surfaceId": "current_interface", "components": done}}]))
    assert reply == [{"version": "1.0", "updateComponents": {"surfaceId": press.surface, "components": done}}]


def test_every_button_gets_a_visible_answer(model, press):
    reply = press("Your message was noted in this demo.", *["Nothing to change."]*4)
    root, before, note = reply[0]["updateComponents"]["components"]
    assert note["text"] == "Your message was noted in this demo." and root["children"] == [before["id"], note["id"]]
    assert before["children"] == ["email", "send"]
    # The next answer replaces the line instead of adding another one.
    # A model may claim a change that was refused.
    wrong = [{"id": "send", "component": "Nope"}]
    reply = press(tool("render_dynamic_ui", payload=wrong), "I changed it.", *[json.dumps(wrong)]*3)
    assert reply[0]["updateComponents"]["components"] == [{**note, "text": actions.UNCHANGED}]
    broken = httpx.Response(500, json={"error": {"message": "example-key"}})
    reply = press(broken, broken)
    assert reply[0]["updateComponents"]["components"] == [{**note, "text": actions.UNCHANGED}]
    assert press.stored()["componentsById"]["agent_note"]["text"] == actions.UNCHANGED


def test_samples_stay_simulated(model, run, api, press):
    """Example interfaces must work without a model, and never send it what people type."""
    asked = len(model.seen)
    sample = ui(run("Example: contact-card", thread="temporary"))[0]["createSurface"]["surfaceId"]
    assert sample.startswith("sample-")
    for where in ({"id": sample}, {"id": "ui-unknown"}, {"thread": ""}, {"thread": "another chat"}):
        assert "Demo action completed" in press(**where)[0]["updateComponents"]["components"][0]["text"]
    assert len(model.seen) == asked


def test_a_button_changes_its_own_chat_only(model, press, api):
    """A copied chat has the same surfaces, each with its own content."""
    before = press.stored()
    copy = api.post("/api/sessions", headers={"Idempotency-Key": "copy"}, json={"title": "Copy", "createdAtMs": 1, "updatedAtMs": 1}).json()["id"]
    renamed = {**before, "componentsById": {**before["componentsById"], "email": {**before["componentsById"]["email"], "label": "Work email"}}}
    assert api.patch(f"/api/sessions/{copy}/surfaces", json={"surfaces": [renamed], "removedIds": []}).status_code == 204
    done = [{"id": "send", "component": "Text", "text": "Done"}]
    press(tool("render_dynamic_ui", payload=[{"updateComponents": {"surfaceId": "current_interface", "components": done}}]), "Done", thread=copy)
    assert "Work email" in model.seen[-2]["messages"][1]["content"]
    changed, = api.get("/api/sessions/"+copy).json()["surfaces"]
    assert changed["componentsById"] == {**renamed["componentsById"], "send": done[0]} and press.stored() == before
    press("Noted.", *["Nothing to change."]*4, thread=copy)
    assert press.stored() == before


def test_typed_text_reaches_the_model_with_a_button_only(model, run, api, press):
    typed = {**press.stored(), "dataModel": {"email": "typed@example.org", "plan": "Pro"}}
    assert api.patch(f"/api/sessions/{press.chat}/surfaces", json={"surfaces": [typed], "removedIds": []}).status_code == 204
    label = [{"id": "send", "component": "Text", "text": "Closed"}]
    model.play(tool("agent_router", route=["genui-agent"]), tool("get_a2ui_history"),
               tool("render_dynamic_ui", payload=[{"updateComponents": {"surfaceId": "interface_1", "components": label}}]), "Done", "Closed.")
    run("Close the form", thread=press.chat)
    assert '"plan": "Pro"' in last(model.seen[-3])
    press("Noted.", *["Nothing to change."]*4)
    assert "ada@example.org" in json.dumps(model.seen) and "typed@example.org" not in json.dumps(model.seen)
    # The agent changes a part of the form. What people typed stays.
    assert press.stored()["dataModel"] == typed["dataModel"]


def test_hides_what_people_entered_in_lists():
    surface = {"componentsById": {
        "root": {"id": "root", "component": "Column", "children": {"componentId": "row", "path": "/guests"}},
        "row": {"id": "row", "component": "TextField", "label": "Name", "value": {"@path": "name"}},
        "score": {"id": "score", "component": "Slider", "label": "Score", "max": 5, "value": {"@path": "/form/a~1b"}},
        "fixed": {"id": "fixed", "component": "CheckBox", "label": "Yes", "value": True}},
        "dataModel": {"guests": [{"name": "Ada", "seat": 1}], "form": {"a/b": 3, "title": "Dinner"}}}
    assert shareable(surface) == {"guests": [{"seat": 1}], "form": {"title": "Dinner"}}
    # Here the text is the list item itself, and nothing says which list.
    surface["componentsById"]["row"]["value"] = {"@path": ""}
    assert shareable(surface) == {}


@pytest.mark.parametrize("query,example", [
    ("Show Tokyo's weather as a card", "weather-current"), ("Create a flight status card", "flight-status"),
    ("music player", "music-player"), ("build a contact card", "contact-card")])
def test_example_search(query, example):
    assert asyncio.run(search(query)) == example


@pytest.mark.parametrize("prompt,names", [
    ("What's the weather in Austin?", ["agent_router", "get_weather_data"]),
    ("Create a registration form", ["agent_router"]),
    ("Reserve two seats", ["reserveSeats"]),
])
def test_guided_prompts_without_tools(model, run, prompt, names):
    refuse = lambda body: httpx.Response(400, json={"error": {"message": "tools unsupported"}}) if "tools" in body else "leak"
    model.play(refuse, *([lambda body: "```json\n"+json.dumps(CARD)+"\n```"] if "form" in prompt else []))
    frames = run(prompt)
    assert [name for name, _ in calls(frames)] == names
    if "weather" in prompt:
        assert "20.0 °C / 68.0 °F" in text(frames) and model.place == "Austin"
    if "form" in prompt:
        assert ui(frames)[0]["createSurface"]["dataModel"] == {"city": "Austin"}
    assert frames[-1]["type"] == "RUN_FINISHED"


def test_text_only_model_still_chats(model, run):
    model.play(httpx.Response(400, json={"error": {"message": "no tools"}}), "Hi")
    assert text(run("Hello")) == "Hi"
    assert [m["role"] for m in model.seen[1]["messages"]] == ["user"] and "tools" not in model.seen[1]
    made = {"role": "assistant", "toolCalls": [{"id": "a", "type": "function", "function": {"name": "reserveSeats", "arguments": "{}"}}]}
    for status, expected in (("reserved", "Simulated reservation confirmed."), ("denied", "Reservation cancelled.")):
        model.play(httpx.Response(400, json={"error": {"message": "no tools"}}))
        assert text(run("Reserve", made, {"role": "tool", "toolCallId": "a", "content": json.dumps({"status": status})})) == expected


def test_model_ignores_its_tools(model, run):
    # The first reply is held back, the numbers come from the tool, and the interface is still drawn.
    model.play("I can't check the weather.", "It is 35 °C.", "It is 20 °C.", "20 °C in Austin.")
    frames = run("What's the weather in Austin?")
    assert text(frames) == "20 °C in Austin." and model.place == "Austin"
    assert [name for name, _ in calls(frames)] == ["agent_router", "get_weather_data"]
    model.play("Sure, a dashboard!", "I would draw it.", json.dumps(CARD), "Here it is.")
    frames = run("Build a support dashboard")
    assert text(frames) == "Here it is." and len(ui(frames)) == 1


def test_agent_has_a_turn_limit(model, run):
    model.play(tool("agent_router", route="genui-agent"), *[tool("example_search", query="card")]*(MAX_TURNS-1),
               json.dumps(CARD), "Here.")
    assert len(ui(run("Draw a card"))) == 1


def test_examples_need_no_model(model, run):
    frames = run("Example: flight-status")
    assert text(frames) == "Flight Status" and ui(frames) and not model.seen


def test_failures_stay_private(model, run, caplog):
    secret = "sk-or-secret"
    with caplog.at_level(logging.DEBUG):
        for reply in (httpx.Response(401, json={"error": {"message": f"Malformed token {secret}"}}),
                      httpx.ReadTimeout(f"offline {secret}")):
            model.play(reply)
            assert run("Hello "+secret)[-1] == {"type": "RUN_ERROR", "code": "INFERENCE_FAILED", "message": agui.FAILED}
    ours = [r for r in caplog.records if r.name.startswith(("app", "ag_ui"))]
    assert ours and secret not in "".join(f"{r.getMessage()} {r.exc_text or ''} {r.exc_info or ''}" for r in ours)


def test_time_limit(model, run, monkeypatch):
    async def slow(place):
        await asyncio.sleep(5)
    monkeypatch.setattr(tools, "weather", slow)
    monkeypatch.setattr(agui, "TIME_LIMIT", .4)
    model.play(tool("agent_router", route=["weather-agent"]), tool("get_weather_data", loc="Austin"))
    assert run("Go")[-1]["type"] == "RUN_ERROR"


def test_thinking(model, run, monkeypatch):
    def reply(body):
        gemma = body["model"].startswith("gemma")
        on = system(body).startswith("<|think|>") if gemma else body.get("reasoning_effort") == "high"
        if body["model"] == "fixed" and "reasoning_effort" in body:
            return httpx.Response(400, json={"error": {"message": "unknown field"}})
        return sse(*([{"reasoning": "Hm"}, {"reasoning_content": "m"}] if on else []), {"content": "Hi"})

    def ask(name, turns=1, url="http://localhost:1234/v1", label="", **props):
        model.seen.clear()
        model.play(*[reply]*turns)
        provider(monkeypatch, model=name, url=url, name=label)
        return text(run("Hello", **props)), [b.get("reasoning_effort") for b in model.seen]

    assert ask("demo") == ("Hi", [None])
    assert ask("demo", thinking=False) == ("Hi", ["none"])
    assert ask("demo", thinking=True) == ("<think>Hmm</think>Hi", ["high"])
    assert ask("google/gemma-4-e4b", thinking=False) == ("Hi", ["none"])
    assert ask("gemma-4-e4b", thinking=True) == ("<think>Hmm</think>Hi", [None])
    assert ask("gemma-4-e4b", url="http://localhost:4321/v1", label="LM Studio", thinking=True)[1] == [None]
    for url, label in (("http://localhost:11434/v1", ""), ("http://localhost:4321/v1", "Ollama"), ("https://api.example.com/v1", "")):
        assert ask("gemma-4-e4b", url=url, label=label, thinking=True)[1] == ["high"]
    # Tools stay available when only the thinking setting is refused.
    assert ask("fixed", 2, thinking=True) == ("Hi", ["high", None])
    assert "tools" in model.seen[-1]


def test_names_a_chat(model, run, api, caplog):
    prompt = "Write a title.\n\n<conversation>\nUser: Build a dashboard\n</conversation>"

    def ask(*replies):
        model.seen.clear()
        model.play(*replies)
        return run(prompt, thread="title_1", thinking=True)

    frames = ask("Support dashboard")
    assert text(frames) == "Support dashboard"
    assert [f["type"] for f in frames] == ["RUN_STARTED", "TEXT_MESSAGE_START", "TEXT_MESSAGE_CONTENT",
                                           "TEXT_MESSAGE_END", "RUN_FINISHED"]
    # One question without an agent's instructions or tools. A title needs no thinking.
    asked, = model.seen
    assert asked["messages"] == [{"role": "user", "content": prompt}]
    assert "tools" not in asked and asked["reasoning_effort"] == "none"
    assert api.get("/api/sessions").json()["sessions"] == []

    refused = httpx.Response(400, json={"error": {"message": "unknown field"}})
    assert text(ask(refused, "Support dashboard")) == "Support dashboard"
    assert "reasoning_effort" not in model.seen[-1]

    assert [f["type"] for f in ask("")] == ["RUN_STARTED", "RUN_FINISHED"]
    failed = ask(httpx.Response(401, json={"error": {"message": "sk-secret"}}))
    assert failed[-1] == {"type": "RUN_ERROR", "code": "INFERENCE_FAILED", "message": agui.FAILED}
    assert "sk-secret" not in "".join(r.getMessage() for r in caplog.records if r.name.startswith("app"))


def test_plain_chat(model, api):
    model.play(sse({"reasoning": "Hm"}, {"content": "Hi there"}))
    assert api.post("/api/chat", json={"message": "Hello"}).json() == {"response": "Hi there"}
    model.play(httpx.Response(500, json={"error": {"message": "secret"}}))
    failed = api.post("/api/chat", json={"message": "Hello"})
    assert failed.status_code == 502 and "secret" not in failed.text
    assert api.post("/api/chat", json={"message": " "}).status_code == 422


def test_weather_lookup(monkeypatch):
    factory = httpx.AsyncClient

    def handle(request):
        if "geocoding" in request.url.host:
            found = [{"name": "Oslo", "country": "Norway", "latitude": 59.9, "longitude": 10.7}]
            return httpx.Response(200, json={"results": found} if request.url.params["name"] == "Oslo" else {})
        if request.url.params["latitude"] != "59.9":
            return httpx.Response(500)
        return httpx.Response(200, json={
            "current": {"temperature_2m": 10, "relative_humidity_2m": 80, "wind_speed_10m": 5, "weather_code": 61},
            "daily": {"time": ["2026-01-01"], "temperature_2m_max": [12], "temperature_2m_min": [-40], "weather_code": [3]}})

    monkeypatch.setattr(tools.httpx, "AsyncClient", lambda **o: factory(transport=httpx.MockTransport(handle), **o))
    look = lambda place: json.loads(asyncio.run(tools.get_weather_data.ainvoke({"loc": place})))
    found = look("Oslo")
    assert (found["location"], found["temperature_f"], found["description"]) == ("Oslo, Norway", 50.0, "Light rain")
    assert found["forecast"][0]["low_f"] == -40 and found["forecast"][0]["description"] == "Overcast"
    assert "No place" in look("Nowhere")["error"]


def test_routes_and_places():
    names = lambda prompt: [c["args"].get("route", c["name"]) for c in route(prompt, ["reserveSeats"])]
    assert names("Show the weather in Oslo as a card") == [["weather-agent", "genui-agent"]]
    assert names("Book 2 seats") == ["reserveSeats"] and not route("Book 2 seats")
    for chat in ("What is a chart?", "Send me information", "What is weather?", "Who won the FIFA world cup?"):
        assert not names(chat)
    assert place("Show the weather in New York as a card") == "New York"
    assert place("Is it cold?", "Weather for São Paulo, please") == "São Paulo" and place("Hi") is None


def test_reads_loose_json():
    assert as_messages("<think>[1]</think>Sure!\n```json\n"+json.dumps(CARD)+"\n``` Enjoy") == CARD
    for broken in ("none", [], [1], [{"version": "1.0"}]):
        with pytest.raises(ValueError):
            as_messages(broken)


@pytest.fixture
def env(monkeypatch):
    from app.core.config import Settings
    from app.utils import llm_factory

    def load(**values):
        for name in ("PROVIDER", "MODEL", "API_KEY", "BASE_URL"):
            monkeypatch.setenv("INFERENCE_"+name, values.get(name, ""))
        monkeypatch.setattr(llm_factory, "get_settings", lambda: Settings(_env_file=None))
        return Provider.default()
    return load


def test_provider_names(env):
    assert (env().label, env().url) == ("Ollama", "http://127.0.0.1:11434/v1")
    assert env(PROVIDER="LM Studio").url == "http://127.0.0.1:1234/v1"
    groq = env(PROVIDER="groq", API_KEY="secret", MODEL="m")
    assert (groq.label, groq.url, groq.model, groq.key.get_secret_value()) == ("Groq", PROVIDERS["groq"][1], "m", "secret")
    # An address moves a known provider, and adds any other one.
    assert env(PROVIDER="ollama", BASE_URL="http://localhost:9000/v1/").url == "http://localhost:9000/v1"
    other = env(PROVIDER="My Cloud", BASE_URL="https://ai.example.com/v1", API_KEY="k")
    assert (other.label, other.url) == ("My Cloud", "https://ai.example.com/v1")
    assert env(BASE_URL="https://ai.example.com/v1").label == "ai.example.com"
    for url in dict(PROVIDERS.values()).values():
        Provider(url=url)


@pytest.mark.parametrize("values,message", [
    ({"PROVIDER": "gorq", "API_KEY": "secret"}, "not a known name"),
    ({"PROVIDER": "openai"}, "INFERENCE_API_KEY is missing. OpenAI needs one"),
    ({"PROVIDER": "other", "BASE_URL": "http://remote.example/v1", "API_KEY": "secret"}, "INFERENCE_BASE_URL must use HTTPS"),
    ({"PROVIDER": "other", "BASE_URL": "https://me:secret@remote.example/v1"}, "INFERENCE_BASE_URL must be a web address"),
])
def test_provider_mistakes(env, values, message):
    with pytest.raises(ValueError, match=message) as error:
        env(**values)
    assert "secret" not in str(error.value)
