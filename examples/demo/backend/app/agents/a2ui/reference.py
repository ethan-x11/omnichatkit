"""What the UI agent reads about A2UI: the SDK's prompt, and a short form for the plain text fallback."""
from a2ui.core.basic_catalog.v1_0 import BasicCatalog
from a2ui.inference_formats.direct_json.format import DirectJsonFormat
from a2ui.utils import load_examples

from app.agents.a2ui.catalog import BASIC, CUSTOM, HERE
from app.agents.a2ui.repair import properties
from app.agents.a2ui.surfaces import ACTIONS

NAMES = {"Child": "ID", "ChildList": '[IDs] or {"path", "componentId"}', "Action": "action", "Weight": "number",
         "DynamicString": "text", "DynamicNumber": "number", "DynamicBoolean": "boolean", "DynamicStringList": "[texts]",
         "DynamicValue": "value", "DataBinding": "binding", "FunctionCall": "call"}


def kind(rule: dict) -> str:
    if "$ref" in rule:
        name = rule["$ref"].rsplit("/", 1)[-1]
        return NAMES.get(name, name)
    if "enum" in rule:
        return "|".join(map(str, rule["enum"]))
    if options := rule.get("oneOf") or rule.get("anyOf"):
        return " or ".join(dict.fromkeys(map(kind, options)))
    if rule.get("type") == "array":
        return f"[{kind(rule.get('items', {}))}]"
    if rule.get("type") == "object" and rule.get("properties"):
        return "{" + fields(rule) + "}"
    return str(rule.get("type", "value")).replace("string", "text")


def required(schema: dict) -> set:
    return {*schema.get("required", []), *(name for part in schema.get("allOf", []) for name in required(part))}


def fields(schema: dict) -> str:
    needed = required(schema)
    return ", ".join(f"{name}{'' if name in needed else '?'}: {kind(rule)}"
                     for name, rule in properties(schema).items() if name not in ("component", "weight"))


def lines(entries: dict) -> str:
    return "\n".join(f"- {name} {{ {fields(schema)} }}" for name, schema in entries.items())


COMPONENTS = lines(BASIC["components"])
WIDGETS = lines(CUSTOM["components"])


schema_manager = DirectJsonFormat(catalogs=[BasicCatalog()], allowed_messages=ACTIONS)


def generate_system_prompt(role_description: str, ui_description="", include_schema=False, include_examples=False,
                           validate_examples=False) -> str:
    """The SDK had this method until it gained A2UI 1.0. It now returns the parts, and this joins them."""
    generator = schema_manager.prompt_generator
    parts = [role_description, ui_description, generator.generate_base_rules()]
    if include_schema:
        parts.append(generator.generate_catalog_instructions())
    if include_examples:
        parts.append(load_examples(schema_manager.catalogs, str(HERE.parent / "examples"), validate=validate_examples))
    return "\n\n".join(part.strip() for part in parts if part)
