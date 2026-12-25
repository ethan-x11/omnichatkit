"""The current content of a surface, in the format OmniChatKit restores a saved chat from."""
import re
from copy import deepcopy

from app.agents.a2ui.catalog import BASIC, validate

ACTIONS = ("createSurface", "updateComponents", "updateDataModel", "deleteSurface")
INPUTS = ("TextField", "CheckBox", "ChoicePicker", "Slider", "DateTimeInput")


def write(node, keys, value):
    """Follow the data model rules of the browser. None deletes, and only existing lists take an index."""
    if not keys:
        return value
    key, *rest = keys
    if not isinstance(node, (dict, list)):
        if value is None:
            return node
        if node is not None:
            raise ValueError("Cannot write through a scalar")
        node = {}
    if isinstance(node, list):
        if not re.fullmatch(r"0|[1-9][0-9]*", key) or int(key) > len(node):
            raise ValueError("Unknown list index")
        index = int(key)
        result = write(node[index] if index < len(node) else None, rest, value)
        return node[:index] + ([] if result is None else [result]) + node[index+1:]
    result = write(node.get(key), rest, value)
    if result is None:
        return {k: v for k, v in node.items() if k != key}
    return {**node, key: result}


def apply(surface, message):
    """Return the surface after one message. A new surface starts from None."""
    if create := message.get("createSurface"):
        surface = {"surfaceId": create["surfaceId"], "catalogId": create.get("catalogId", BASIC["catalogId"]),
                   "sendDataModel": create.get("sendDataModel", False), "dataModel": create.get("dataModel", {}),
                   "componentsById": {}}
    if update := message.get("updateDataModel"):
        path = update.get("path", "/")
        if path not in ("", "/") and not path.startswith("/"):
            raise ValueError("Expected an absolute path")
        keys = [] if path in ("", "/") else [k.replace("~1", "/").replace("~0", "~") for k in path[1:].split("/")]
        model = write(surface["dataModel"], keys, update["value"])
        if not isinstance(model or {}, dict):
            raise ValueError("Expected an object at the data model root")
        return {**surface, "dataModel": model or {}}
    components = next((message[op].get("components", []) for op in ACTIONS[:2] if op in message), [])
    return {**surface, "componentsById": {**surface["componentsById"], **{item["id"]: item for item in components}}}


def opening(surface):
    """One message that recreates the surface."""
    fields = {k: deepcopy(surface[k]) for k in ("surfaceId", "catalogId", "sendDataModel", "dataModel")}
    return {"version": "1.0", "createSurface": {**fields, "components": [*surface["componentsById"].values()]}}


def annotated(surface, text):
    """The messages that show a short line below everything else on the surface."""
    root = surface["componentsById"]["root"]
    line = {"id": "agent_note", "component": "Text", "text": text}
    children = root.get("children")
    parts = [line] if isinstance(children, list) and "agent_note" in children else [
        {"id": "root", "component": "Column", "children": ["agent_content", "agent_note"]}, {**root, "id": "agent_content"}, line]
    return [{"version": "1.0", "updateComponents": {"surfaceId": surface["surfaceId"], "components": parts}}]


def updated(surface, messages):
    """Check an update against everything already on the surface, and return the result."""
    validate([opening(surface), *messages])
    for message in messages:
        surface = apply(surface, message)
    validate([opening(surface)])
    return surface


def created(messages):
    surface = None
    for message in messages:
        surface = apply(surface, message)
    return surface


def shareable(surface):
    """The data for the model, without what people entered. A button sends that when they press it."""
    names = set()
    for part in surface["componentsById"].values():
        value = part.get("value")
        if part["component"] in INPUTS and isinstance(value, dict) and "@path" in value:
            # A field in a list has a different path in each row, but always the same name.
            keys = [key for key in value["@path"].split("/") if key and not key.isdigit()]
            if not keys:
                return {}
            names.add(keys[-1].replace("~1", "/").replace("~0", "~"))

    def without(node):
        if isinstance(node, dict):
            return {key: without(value) for key, value in node.items() if key not in names}
        return [without(value) for value in node] if isinstance(node, list) else node
    return without(surface["dataModel"])
