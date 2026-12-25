"""The generative UI agent and its tools."""
import asyncio
import json
import logging
import re
from typing import Annotated, Any
from uuid import uuid4

from json_repair import repair_json
from jsonschema import ValidationError
from langchain_core.callbacks import adispatch_custom_event
from langchain_core.messages import AIMessage, HumanMessage, SystemMessage, ToolMessage
from langchain_core.runnables import RunnableConfig
from langchain_core.tools import tool
from openai import APIError
from pydantic import WithJsonSchema

from app.agents.a2ui.catalog import BASIC, CUSTOM, DASHBOARD, EXAMPLES, INBOUND, MissingComponents, replay
from app.agents.a2ui.reference import COMPONENTS, WIDGETS, generate_system_prompt
from app.agents.a2ui.repair import repair, salvage, wrap
from app.agents.a2ui.surfaces import ACTIONS, created, shareable, updated
from app.agents.context import GENUI, MAX_TURNS, Run, ask, assignment, begin, current, request, say, text_of, turn
from app.agents.prompts.agent_prompts import (A2UI_RULES, CHANGE_PROMPT, CUSTOM_CATALOG_NOTE, INTERFACE_PROMPT,
                                               ROLE_DESCRIPTION, UI_DESCRIPTION, USE_THE_TOOL)
from app.agents.tools import Names
from app.services.example_indexer import search
from app.services.session_service import store

logger = logging.getLogger(__name__)
PROBLEMS = (ValueError, TypeError, KeyError, AttributeError, ValidationError, RecursionError)
# Failed tries with the tool, and in total. The rest are plain text, which some models write better.
TOOL_FAILURES, MAX_FAILURES = 2, 4
CATALOG = {**BASIC["components"], **CUSTOM["components"]}
reference = {"components": COMPONENTS, "widgets": WIDGETS, "analytics": CUSTOM["catalogId"]}
# Ask for text, because local models lose track of deeply nested arguments. Objects are welcome too.
Payload = Annotated[Any, WithJsonSchema({"type": "string"})]
SYSTEM_PROMPT = generate_system_prompt(
    role_description=ROLE_DESCRIPTION,
    ui_description=CUSTOM_CATALOG_NOTE.format(catalog_id=CUSTOM["catalogId"], catalog_prompt=WIDGETS)+UI_DESCRIPTION+A2UI_RULES,
    include_schema=True,
    include_examples=False,
    validate_examples=False,
)


def read_json(text: str):
    """Read JSON from a model that may add thoughts, a code fence or a sentence around it."""
    text = re.sub(r"<think>.*?</think>", "", text, flags=re.S)
    start = re.search(r"[\[{]", text)
    if not start:
        raise ValueError("No JSON found")
    try:
        return json.JSONDecoder().raw_decode(text, start.start())[0]
    except ValueError:
        return salvage(text) or repair_json(text[start.start():], return_objects=True)


def as_messages(payload, op="createSurface") -> list[dict]:
    payload = wrap(read_json(payload) if isinstance(payload, str) else payload, op)
    if not isinstance(payload, list) or not payload or len(payload) > 32:
        raise ValueError("Expected a list of 1 to 32 messages")
    if any(not isinstance(m, dict) or sum(op in m for op in ACTIONS) != 1 for m in payload):
        raise ValueError("Every message needs exactly one of " + ", ".join(ACTIONS))
    return repair(payload)


def content(message) -> dict:
    return next(message[op] for op in ACTIONS if op in message)


def explain(error) -> str:
    """A hint that a model can act on. Schema errors repeat the whole schema, so name the place only."""
    if isinstance(error, ValidationError):
        # The deepest problem belongs to the kind of message that was meant.
        cause = min(error.context, key=lambda e: (-len(e.path), len(e.message)), default=error)
        return f"{'/'.join(map(str, cause.absolute_path)) or 'message'}: {cause.message[:300]}"
    if isinstance(error, KeyError):
        return f"Unknown or missing name {str(error)[:100]}"
    return str(error)[:300]


async def publish(run: Run, frames: list[dict]):
    run.drawn += 1
    run.frames += frames
    for frame in frames:
        await adispatch_custom_event("a2ui", frame)


def waiting(run: Run, given: str, messages: list[dict]) -> list[dict]:
    """The messages after the ones that were held back, unless they start over."""
    return messages if "createSurface" in messages[0] else [*run.drafts.get(given, []), *messages]


async def show(run: Run, messages: list[dict], target="", sample=False) -> str:
    """Check the messages for one surface, send them to the browser and remember the result."""
    # With a target there is only one surface to change, whatever the model calls it.
    given, *others = {target or str(content(m).get("surfaceId") or next(iter(run.drafts), "main")) for m in messages}
    if others:
        raise ValueError("Send one surface at a time")
    id = run.names.get(given, given)
    known = run.surfaces.get(id)
    if any("deleteSurface" in m for m in messages):
        if not known or len(messages) > 1:
            raise ValueError("Delete one interface at a time, with a surfaceId from get_a2ui_history")
        frame = {"version": "1.0", "deleteSurface": {"surfaceId": id}}
        INBOUND.validate(frame)
        del run.surfaces[id]
        await asyncio.to_thread(store().delete_surface, run.session, id)
        await publish(run, [frame])
        return json.dumps({"status": "deleted", "surfaceId": given})
    if known and "createSurface" in messages[0]:
        # The model named an existing surface, so it means that one. Turn the rest into a change.
        first = messages[0]["createSurface"]
        messages = [{"version": "1.0", "updateDataModel": {"path": "/"+key, "value": value}}
                    for key, value in (first.get("dataModel") or {}).items()] + messages[1:]
        if first.get("components"):
            messages.append({"version": "1.0", "updateComponents": {"components": first["components"]}})
    if known and not messages:
        return f"The surface {given} is already on the screen. Change it with updateComponents, or finish with a short summary."
    messages = waiting(run, given, messages)
    if not known and "createSurface" not in messages[0]:
        raise ValueError("Unknown surfaceId. Use one from get_a2ui_history, or start with createSurface")
    try:
        if known:
            frames = [{**m, op: {**m[op], "surfaceId": id}} for m in messages for op in ACTIONS if op in m]
            surface = updated(known, frames)
        else:
            # IDs of the model repeat between chats. The browser needs unique ones.
            # The page may send what people enter to the agent, but never from a sample.
            id = ("sample-" if sample else "ui-") + uuid4().hex
            frames = replay(messages, id)
            surface = created(frames)
            run.names[given] = id
    except MissingComponents:
        run.drafts[given] = messages
        raise
    run.drafts.pop(given, None)
    run.surfaces[id] = surface
    await asyncio.to_thread(store().save_surface, run.session, surface)
    await publish(run, frames)
    return json.dumps({"status": "shown", "surfaceId": given})


def find_twin(run: Run, messages: list[dict]) -> str:
    """The name of an earlier surface with nearly the same components, if these messages would add another."""
    given = content(messages[0]).get("surfaceId")
    messages = waiting(run, given, messages)
    if "createSurface" not in messages[0] or run.drawn or run.names.get(given, given) in run.surfaces:
        return ""
    new = {part.get("id") for m in messages for part in content(m).get("components", []) if isinstance(part, dict)}
    for id, surface in reversed(run.surfaces.items()):
        same = new & surface["componentsById"].keys()
        if len(same) > 2 and len(same) > .6 * len(new | surface["componentsById"].keys()):
            return name_of(run, id)
    return ""


@tool(parse_docstring=True)
async def render_dynamic_ui(config: RunnableConfig, payload: Payload) -> str:
    """Render a dynamic A2UI interface, or change one.

    Args:
        payload: One or more A2UI messages as JSON on a single line, without indentation.
    """
    run = current(config)
    # Several calls in one turn arrive together. Keep their order.
    async with run.lock:
        try:
            messages = as_messages(payload, "updateComponents" if run.action or run.drafts else "createSurface")
            if not (run.action or run.twin) and (twin := find_twin(run, messages)):
                run.twin = twin
                return (f"Not shown, because this looks like {twin}, which is already on the screen. To change it, send "
                        f"updateComponents or updateDataModel with the surfaceId {twin}. For a separate interface, send this again.")
            return await show(run, messages, run.action)
        except MissingComponents as exc:
            # Building a surface in steps is fine, as long as there is progress.
            run.failures += exc.ids == run.missing
            run.missing = exc.ids
            return f"Not visible yet. {exc}. Send them now with updateComponents for the same surface."
        except PROBLEMS as exc:
            run.failures += 1
            logger.info("Model UI rejected (%s)", type(exc).__name__)
            return "Not shown. " + explain(exc)


def name_of(run: Run, id: str) -> str:
    return next((name for name, known in run.names.items() if known == id), id)


def describe(run: Run, surface: dict) -> dict:
    return {"surfaceId": name_of(run, surface["surfaceId"]), "components": [*surface["componentsById"].values()],
            "dataModel": shareable(surface)}


def outline(run: Run) -> str:
    """One line for each interface in the chat, so that the agent knows what it can change."""
    rows = []
    for id, surface in run.surfaces.items():
        parts = surface["componentsById"].values()
        labels = [part[key] for part in parts for key in ("title", "text", "label") if isinstance(part.get(key), str)]
        rows.append(f"- {name_of(run, id)}: {', '.join(labels[:4] or dict.fromkeys(p['component'] for p in parts))[:160]}")
    if not rows:
        return "\n## Surfaces in this conversation\n\nNone yet."
    return ("\n## Surfaces in this conversation, newest last\n\nThey exist already. To change one, send `updateComponents` or "
            "`updateDataModel` with its surfaceId, and never `createSurface`.\n\n" + "\n".join(rows[-12:]))


@tool(parse_docstring=True)
async def get_a2ui_history(config: RunnableConfig, surface_id: str = "") -> str:
    """Get the current content of the interfaces that are already in this conversation, newest last.

    Args:
        surface_id: The interface to read. Leave it out for the three newest ones.
    """
    run = current(config)
    chosen = run.surfaces.get(run.names.get(surface_id, surface_id))
    found = [chosen] if chosen else [*run.surfaces.values()][-3:]
    return json.dumps([describe(run, surface) for surface in found], ensure_ascii=False)


async def closest(query: str) -> list[dict]:
    text = query.lower()
    if re.search(r"\b(dashboard|chart|gauge|table)", text):
        return DASHBOARD
    return EXAMPLES["advanced-form-validator" if "form" in text else await search(query)]["messages"]


@tool(parse_docstring=True)
async def example_search(query: str) -> str:
    """Search the local examples for a relevant A2UI interface to use as a reference.

    Args:
        query: What the interface is for, for example "weather card".
    """
    return json.dumps(await closest(query), ensure_ascii=False)


@tool(parse_docstring=True)
def catalog_search(component_names: Names) -> str:
    """Get the schema of specific components from the A2UI catalogs.

    Args:
        component_names: The names of the components. An empty list returns all names.
    """
    if not component_names:
        return "Available components: " + ", ".join(CATALOG)
    return json.dumps({name: CATALOG.get(name, "Component not found in catalog.") for name in component_names[:10]})


tools = [render_dynamic_ui, example_search, catalog_search, get_a2ui_history]


def stop(run: Run, error: APIError):
    """The server can fail in mid-reply, for example when the text gets too long. The template still works."""
    logger.warning("Model server failed while drawing (%s)", type(error).__name__)
    run.failures, run.stopped = MAX_FAILURES, True


async def write(run: Run, instructions: str, task: str, target="") -> bool:
    """For a model that does not use the tools well: ask for the messages as text."""
    op = "updateComponents" if target else "createSurface"
    while run.failures < MAX_FAILURES:
        try:
            answer = await ask(run, [SystemMessage(instructions), HumanMessage(task)], visible=False)
            messages = as_messages(text_of(answer), op)
            if op == "createSurface":
                if op not in messages[0]:
                    raise ValueError("Expected a new surface")
                run.names.pop(str(content(messages[0]).get("surfaceId") or "main"), None)
            await show(run, messages, target)
            return True
        except PROBLEMS as exc:
            run.failures += 1
            logger.info("Model UI rejected (%s)", type(exc).__name__)
            instructions += f" The previous response failed validation: {explain(exc)} Simplify and match the format exactly."
        except APIError as exc:
            stop(run, exc)
    return False


async def change(run: Run, name: str, task: str) -> bool:
    return await write(run, CHANGE_PROMPT.format(surface=name, **reference), task, name)


async def draw(run: Run, prompt: str, task: str) -> str:
    """Draw without the tools, and show a labeled template if that fails as well."""
    if run.twin:
        now = json.dumps(describe(run, run.surfaces[run.names[run.twin]]), ensure_ascii=False)
        if await change(run, run.twin, f"{task}\n\nThe current content of {run.twin}: {now}"):
            return "The interface on the screen has changed."
        # Nothing was wrong with the first drawing, so a template would not help here.
        return "The interface could not be changed."
    template = await closest(prompt)
    if await write(run, INTERFACE_PROMPT.format(example=json.dumps(template), **reference), task):
        return "The interface is on the screen."
    label = "Template fallback · " + ("The model server stopped too early." if run.stopped else "The model returned invalid UI.")
    await say(label)
    run.names.clear()
    await show(run, template, sample=True)
    return label


async def show_written(run: Run, reply: str) -> bool:
    """The SDK's rules also describe messages as text between tags, and some models prefer that to the tool."""
    blocks = re.findall(r"<a2ui-json>(.*?)(?:</a2ui-json>|\Z)", reply, re.S)
    if not blocks:
        return False
    try:
        messages = [m for block in blocks for m in as_messages(block, "updateComponents" if run.action else "createSurface")]
        if not run.action and (twin := find_twin(run, messages)):
            run.twin = twin
            return False
        await show(run, messages, run.action)
        return True
    except PROBLEMS as exc:
        run.failures += 1
        logger.info("Model UI rejected (%s)", type(exc).__name__)
        return False


async def genui_agent(state, config: RunnableConfig):
    run = current(config)
    start, count = begin(state, GENUI)
    if count == 1:
        run.failures = run.drawn = 0
        run.stopped = False
    reply = None
    broken = sum(isinstance(m, ToolMessage) and m.status == "error" for m in state["messages"][start:])
    if run.tools and count < MAX_TURNS and run.failures + broken < TOOL_FAILURES:
        try:
            reply = await ask(run, [SystemMessage(SYSTEM_PROMPT+outline(run)+USE_THE_TOOL), *assignment(state, start)], tools, visible=False)
        except APIError as exc:
            # Some servers fail on a reply they cannot read as a tool call. Plain text may still work.
            logger.warning("Model server failed on a tool call (%s)", type(exc).__name__)
            run.failures += 1
    if reply and not reply.tool_calls and not run.drawn and await show_written(run, text_of(reply)):
        reply = AIMessage("The interface is on the screen.")
    if run.action:
        if not (reply and reply.tool_calls or run.drawn):
            if run.failures or broken:
                reply = None  # Whatever it says about its change, nothing changed.
            await change(run, run.action, text_of(state["messages"][0]))
        reply = reply or AIMessage("")
    elif not (reply and reply.tool_calls):
        if not run.drawn:
            task = assignment({**state, "messages": state["messages"][:start]}, start)[-1]
            reply = AIMessage(await draw(run, request(state), task.content))
        elif not (reply and text_of(reply)):
            reply = AIMessage("The interface is on the screen.")
    return turn(state, GENUI, start, count, reply)
