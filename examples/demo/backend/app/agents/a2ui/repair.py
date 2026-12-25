"""Repair the harmless mistakes of small models, so that the checks only reject real problems."""
import json
import re
from difflib import get_close_matches
from uuid import uuid4

from app.agents.a2ui.catalog import BASIC, CUSTOM
from app.agents.a2ui.surfaces import ACTIONS

# A2UI 1.0 writes headings as Markdown. Models know them as styles from other toolkits.
HEADINGS = {"h1": "# ", "title": "## ", "h2": "## ", "header": "### ", "heading": "### ", "h3": "### ",
            "subtitle": "#### ", "h4": "#### ", "h5": "##### "}

FIELDS = {"surfaceId", "catalogId", "components", "dataModel", "path", "value"}
# What an input holds before anyone uses it.
EMPTY = {"TextField": "", "CheckBox": False, "ChoicePicker": [], "Slider": 0, "DateTimeInput": ""}


def properties(schema) -> dict:
    found = dict(schema.get("properties", {}))
    for part in schema.get("allOf", []):
        found.update(properties(part))
    return found


# Options that only change the look. In the two inputs left out, a wrong option can change how they work.
STYLES = {name: {key: rule["enum"] for key, rule in properties(schema).items() if "enum" in rule}
          for name, schema in BASIC["components"].items() if name not in ("TextField", "ChoicePicker")}


ICONS = next(rule["enum"] for rule in properties(BASIC["components"]["Icon"])["name"]["oneOf"] if "enum" in rule)


TOKEN = re.compile(r'[\s,]*("(?:[^"\\]|\\.)*"|[\[\]{}:]|[^\s,\[\]{}:"]+)', re.S)
COLON = re.compile(r"\s*:")


def lenient(text: str, place: int):
    """Read one JSON value and return it with the place after it.

    What comes next decides where an object or a list ends, because small models lose count of the brackets.
    """
    token = TOKEN.match(text, place)
    if not token:
        return None, len(text)
    mark, place = token[1], token.end()
    if mark == "{":
        item = {}
        while token := TOKEN.match(text, place):
            colon = COLON.match(text, token.end())
            if token[1] == "}":
                return item, token.end()
            if token[1][0] != '"' or not colon:
                return item, place  # This belongs to a parent.
            item[token[1][1:-1]], place = lenient(text, colon.end())
        return item, len(text)
    if mark == "[":
        items = []
        while token := TOKEN.match(text, place):
            if token[1] == "]":
                return items, token.end()
            if token[1] == "}" and items and isinstance(items[-1], dict):
                place = token.end()  # One too many
                continue
            if token[1] == "}" or token[1][0] == '"' and COLON.match(text, token.end()):
                return items, place
            item, place = lenient(text, place)
            items.append(item)
        return items, len(text)
    try:
        return json.loads(mark, strict=False), place
    except ValueError:
        return mark.strip('"'), place


def salvage(text: str) -> list[dict]:
    """Read the messages of a broken answer one by one, and their components too."""
    messages = []
    ops = [*re.finditer(rf'"({"|".join(ACTIONS)})"\s*:', text)]
    for op, end in zip(ops, [*(op.start() for op in ops[1:]), len(text)]):
        name, start, body = op[1], op.end(), {}
        changes_data = name == "updateDataModel"
        data = re.compile(r'"(value|dataModel)"\s*:' if changes_data else r'"(dataModel)"\s*:').search(text, start, end)
        if data:
            body["value" if changes_data else "dataModel"] = lenient(text, data.end())[0]
        for key in ("surfaceId", "path") if changes_data else ("surfaceId",):
            if value := re.compile(rf'"{key}"\s*:\s*"([^"]*)"').search(text, start, data.start() if data and changes_data else end):
                body[key] = value[1]
        if parts := re.compile(r'"components"\s*:').search(text, start, end):
            body["components"], place = [], parts.end()
            stop = data.start() if data and data.start() > place else end
            while found := re.compile(r'\{\s*"(id|component)"\s*:').search(text, place, stop):
                item, place = lenient(text, found.start())
                if "component" in item:
                    body["components"].append(item)
        messages.append({name: body})
    return messages


def tidy(item: dict):
    name = item["component"]
    if name in CUSTOM["components"]:
        item["@catalogId"] = CUSTOM["catalogId"]
    elif name in BASIC["components"]:
        item.pop("@catalogId", None)
    if name == "Text" and isinstance(item.get("text"), str) and not item["text"].startswith("#"):
        looks = [item[key] for key in ("variant", "style") if isinstance(item.get(key), str)]
        item["text"] = next((HEADINGS[look] for look in looks if look in HEADINGS), "") + item["text"]
        if "${/" in item["text"]:
            item["text"] = {"@call": "formatString", "args": {"value": item["text"]}}
    for key, options in STYLES.get(name, {}).items():
        if key in item and item[key] not in options:
            del item[key]
    if not isinstance(item.get("weight", 1), (int, float)):
        del item["weight"]
    if name == "Icon" and isinstance(item.get("name"), str) and item["name"] not in ICONS:
        item["name"] = next(iter(get_close_matches(item["name"], ICONS, 1)), "info")
    if name == "Button":
        action = item.get("action") if isinstance(item.get("action"), dict) else {}
        if not action.keys() & {"event", "functionCall"}:
            item["action"] = {"event": {"name": str(action.get("name") or item["id"])}}
        elif len(action) > 1:
            item["action"] = {key: action[key] for key in ("event", "functionCall") if key in action}
    match item.get("action"):
        case {"event": {"context": context, **event}} if not isinstance(context, dict):
            item["action"] = {"event": event}


def flatten(components: list) -> list:
    """Nested components become entries of their own, and leave their ID in the parent.

    The browser takes each ID once. A later definition replaces an earlier one, but a nested one gets its own ID,
    because labels such as "text" often repeat with different content.
    """
    names = {item["id"] for item in components if isinstance(item, dict) and isinstance(item.get("id"), str)}
    flat = {}

    def place(item, nested=True):
        if not isinstance(item, dict) or not isinstance(item.get("component"), str) or not isinstance(item.get("id", ""), str):
            return item
        item = {"id": "part_"+uuid4().hex[:8], **{key: value for key, value in item.items() if value is not None}}
        if item["component"] == "Text":
            item.setdefault("text", "")
        if nested and item["id"] in names:
            item["id"] = f"{item['id']}_{uuid4().hex[:6]}"
        names.add(item["id"])
        flat[item["id"]] = item
        if item["component"] == "Button" and "child" not in item:
            label = item.pop("text", None) or item.pop("label", None)
            if label:
                item["child"] = {"component": "Text", "text": label}
        if item["component"] == "Card" and "child" not in item:
            parts = item.pop("children", None) or item.pop("content", None)
            if parts:
                item["child"] = parts
        for key in ("child", "trigger", "content"):
            if isinstance(item.get(key), list):
                item[key] = {"component": "Column", "children": item[key]}
            if key in item:
                item[key] = place(item[key])
        if isinstance(item.get("children"), list):
            if len(item["children"]) == 1 and isinstance(item["children"][0], dict) and "componentId" in item["children"][0]:
                item["children"] = item["children"][0]
        if isinstance(item.get("children"), list):
            item["children"] = [place(child) for child in item["children"]]
        if isinstance(item.get("tabs"), list):
            item["tabs"] = [{**tab, "child": place(tab["child"])} if isinstance(tab, dict) and "child" in tab else tab
                            for tab in item["tabs"]]
        tidy(item)
        return item["id"]

    # What is not a component stays, so that the checks can name it.
    for number, item in enumerate(components):
        if place(item, False) is item:
            flat[number] = item
    return [*flat.values()]


def connect(components: list) -> dict:
    """An input only works if it has a place for what is entered. Return the start values of those without one."""
    start = {}
    for item in components:
        name = item.get("component") if isinstance(item, dict) else None
        if name in EMPTY and not isinstance(item.get("value"), dict):
            value = item.get("value", EMPTY[name])
            start[item["id"]] = [value] if name == "ChoicePicker" and not isinstance(value, list) else value
            item["value"] = {"@path": "/inputs/"+item["id"]}
    return start


def wrap(payload, op: str) -> list:
    """Return the messages. Components without a message around them become one."""
    if isinstance(payload, dict):
        payload = payload.get("messages", [payload])
    if not isinstance(payload, list):
        return payload
    messages = []
    for item in payload:
        used = [name for name in ACTIONS if name in item] if isinstance(item, dict) else []
        if isinstance(item, dict) and item.get("component") in ACTIONS:
            messages.append({item["component"]: item.get("payload")})
        elif len(used) > 1:
            # One object with several actions. The order of ACTIONS is the order they need.
            messages += [{name: item[name]} for name in used]
        else:
            messages.append(item)
    payload = messages
    if payload and all(isinstance(item, dict) and "component" in item for item in payload):
        return [{op: {"components": payload}}]
    return [{op: item} if isinstance(item, dict) and "components" in item and not any(name in item for name in ACTIONS)
            else item for item in payload]


def inside(message: dict, op: str) -> dict:
    """Return the content of a message, with the fields that ended up beside it or below the surface's name."""
    body = {**{key: value for key, value in message.items() if key in FIELDS}, **message[op]}
    match list(message[op].items()):
        case [(name, dict(content))] if name not in FIELDS:
            body = {"surfaceId": name, **content}
    return {key: value for key, value in body.items() if key in FIELDS or key in ("sendDataModel", "metadata")}


def repair(messages: list[dict]) -> list[dict]:
    fixed = []
    for message in messages:
        op = next(op for op in ACTIONS if op in message)
        message = {"version": "1.0", **{key: value for key, value in message.items() if key not in FIELDS or key == op},
                   **({op: inside(message, op)} if isinstance(message[op], dict) else {})}
        if isinstance(message[op], dict):
            body = message[op]
            if op == "updateDataModel" and "value" not in body and "dataModel" in body:
                body["value"] = body.pop("dataModel")
            if op == "updateDataModel" and isinstance(body.get("path"), str) and not body["path"].startswith("/"):
                body["path"] = "/"+body["path"]
            # A surface can only use this catalog, so a guessed address does no harm. Components are checked by name.
            if op == "createSurface" and body.get("catalogId") != BASIC["catalogId"]:
                body.pop("catalogId", None)
            if isinstance(body.get("components"), list):
                body["components"] = flatten(body["components"])
                start = connect(body["components"])
                model = body.get("dataModel") or {}
                if start and op == "createSurface" and isinstance(model, dict):
                    body["dataModel"] = {**model, "inputs": {**(model.get("inputs") or {}), **start}}
                elif op == "updateComponents":
                    # This message cannot carry data, so the data goes ahead in messages of its own.
                    body.pop("dataModel", None)
                    data = {**(model if isinstance(model, dict) else {}), **{"inputs/"+id: value for id, value in start.items()}}
                    where = {"surfaceId": body["surfaceId"]} if "surfaceId" in body else {}
                    fixed += [{"version": "1.0", "updateDataModel": {**where, "path": "/"+key, "value": value}}
                              for key, value in data.items()]
        fixed.append(message)
    return fixed
