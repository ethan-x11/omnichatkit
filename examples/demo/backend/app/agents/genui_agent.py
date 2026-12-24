import json

from jsonschema import ValidationError

from app.agents.a2ui.catalog import BASIC, CUSTOM, DASHBOARD, EXAMPLES, replay
from app.services.example_indexer import search


async def genui_agent(state):
    prompt = state["prompt"]
    text = prompt.lower()
    if state["route"] == "example":
        item = EXAMPLES[text[9:]]
        return item["name"], replay(item["messages"], state["surface"])
    if any(w in text for w in ("dashboard", "chart", "gauge", "table")):
        template = DASHBOARD
    elif "form" in text:
        template = EXAMPLES["advanced-form-validator"]["messages"]
    else:
        template = EXAMPLES[await search(prompt)]["messages"]
    instructions = (
        "Generate a single A2UI 1.0 interface using fictional data. Return ONLY a JSON array of messages. "
        "Use one createSurface with an inline components array and dataModel. Use id root. "
        "Use @path for values. Buttons use action.event with a name and context. Never ask for secrets. "
        f"Basic component names: {', '.join(BASIC['components'])}. "
        f"Use @catalogId {CUSTOM['catalogId']} on custom components only: {json.dumps(CUSTOM['components'])}. "
        f"Example format: {json.dumps(template)}"
    )
    for attempt in range(2):
        answer = await state["api"].chat.completions.create(
            model=state["model"], messages=[{"role": "system", "content": instructions},
                                             {"role": "user", "content": prompt}])
        try:
            raw = answer.choices[0].message.content or ""
            messages = json.loads(raw.strip().removeprefix("```json").removesuffix("```"))
            if isinstance(messages, dict):
                messages = messages.get("messages", [messages])
            if not isinstance(messages, list):
                raise ValueError("Expected array")
            return "Generated interface", replay(messages, state["surface"])
        except (ValueError, TypeError, KeyError, AttributeError, ValidationError, RecursionError):
            if not attempt:
                instructions += " The previous response failed validation. Simplify and match the example exactly."
    return "Template fallback · The model returned invalid UI.", replay(template, state["surface"])
