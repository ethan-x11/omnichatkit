"""Offline A2UI validation shared by generated messages and example replay."""
import json
from copy import deepcopy
from pathlib import Path

from jsonschema import Draft202012Validator, FormatChecker, ValidationError
from referencing import Registry, Resource

HERE = Path(__file__).resolve().parent
SCHEMAS = HERE.parents[5] / "src/a2ui/schemas/v1_0"


def read(file):
    return json.loads(file.read_text(encoding="utf-8"))


EXAMPLES = {f.stem: read(f) for f in sorted((HERE.parent / "examples").glob("*.json"))}
DASHBOARD = read(HERE / "dashboard.json")
CUSTOM = read(HERE / "analytics.json")
BASIC = read(SCHEMAS / "basic_catalog.json")
docs = [read(SCHEMAS / name) for name in ("common_types.json", "agent_to_renderer.json",
                                          "renderer_to_agent.json")]
# Python's identifier test implements Unicode XID_Start / XID_Continue.
component_id = docs[0]["$defs"]["ComponentId"]
component_id.pop("pattern")
component_id["format"] = "component-id"
formats = FormatChecker()
formats.checks("component-id")(lambda value: not isinstance(value, str) or value.isidentifier())
registry = Registry().with_resources((d["$id"], Resource.from_contents(d)) for d in docs)
INBOUND = Draft202012Validator(docs[1], registry=registry, format_checker=formats)
OUTBOUND = Draft202012Validator(docs[2], registry=registry, format_checker=formats)
# Catalog-local references to common_types are relative to the specification directory.
base = docs[0]["$id"].rsplit("/", 1)[0]
catalog = {**BASIC, "$id": base + "/basic_catalog.json"}
validator = Draft202012Validator(catalog, registry=registry, format_checker=formats)
BASIC_TYPES = {name: validator.evolve(schema=schema) for name, schema in BASIC["components"].items()}
EXTRA_TYPES = {name: Draft202012Validator(schema) for name, schema in CUSTOM["components"].items()}


class MissingComponents(ValueError):
    """Everything so far is valid, but the surface names components that nobody has sent yet."""

    def __init__(self, ids):
        self.ids = [str(id)[:80] for id in dict.fromkeys(ids)]
        super().__init__("These components are missing: " + ", ".join(self.ids[:20]))


def validate(messages):
    if not messages or len(messages) > 32 or "createSurface" not in messages[0]:
        raise ValueError("Expected one surface")
    definitions = {}
    for index, msg in enumerate(messages):
        INBOUND.validate(msg)
        op = "createSurface" if not index else "updateComponents" if "updateComponents" in msg else "updateDataModel"
        payload = msg[op]
        if payload.get("catalogId", BASIC["catalogId"]) != BASIC["catalogId"]:
            raise ValueError("Unknown catalog")
        ids = [item["id"] for item in payload.get("components", [])]
        if len(set(ids)) < len(ids):
            raise ValueError("Use each component id once per message")
        for item in payload.get("components", []):
            custom = item.get("@catalogId", BASIC["catalogId"])
            if custom not in (CUSTOM["catalogId"], BASIC["catalogId"]):
                raise ValueError("Unknown component catalog")
            types = EXTRA_TYPES if custom == CUSTOM["catalogId"] else BASIC_TYPES
            try:
                types[item["component"]].validate(item)
            except ValidationError as exc:
                exc.relative_path.appendleft(item["id"])  # So that the message says which component it is.
                raise
            definitions[item["id"]] = item
    if len(definitions) > 256:
        raise ValueError("Component limit exceeded")
    active, done, missing = set(), set(), []

    def visit(key):
        if key not in definitions:
            missing.append(key)
            return
        if key in active:
            raise ValueError(f"The component {key[:80]} contains itself")
        if key in done:
            return
        active.add(key)
        item = definitions[key]
        children = item.get("children", [])
        if isinstance(children, dict):
            children = [children["componentId"]]
        for ref in [*children, *(item[k] for k in ("child", "trigger", "content") if k in item),
                    *(tab["child"] for tab in item.get("tabs", []))]:
            visit(ref)
        active.remove(key)
        done.add(key)
    visit("root")
    if missing:
        raise MissingComponents(missing)


def replay(messages, surface_id):
    frames = deepcopy(messages)
    for msg in frames:
        for op in ("createSurface", "updateComponents", "updateDataModel"):
            if op in msg:
                msg[op]["surfaceId"] = surface_id
    validate(frames)
    # A progressive renderer can evaluate bindings as soon as components arrive.
    for index, frame in enumerate(frames):
        if "updateDataModel" in frame and not frame["updateDataModel"].get("path"):
            frames.insert(1, frames.pop(index))
            break
    return frames


def action_response(action):
    name = action["name"].replace("_", " ")[:64]
    if action["sourceComponentId"] == "add_btn":
        components = [{"id": "add_btn", "component": "Text", "text": "✓ In cart"},
                      {"id": "purchase_btn_text", "component": "Text", "text": "Checkout"}]
    elif action["sourceComponentId"] == "purchase_btn":
        components = [{"id": "actions", "component": "Text", "text": "**✓ Order confirmed** · Demo only. No charge."}]
    else:
        components = [{"id": "root", "component": "Text", "text": f"**{name}** · Demo action completed."}]
    return [{"version": "1.0", "updateComponents": {"surfaceId": action["surfaceId"], "components": components}}]
