"""The manager can only dispatch to a known node in the local graph."""
AGENT_ROUTER = {
    "type": "function",
    "function": {
        "name": "agent_router",
        "description": "Select a specialist to handle the current user request",
        "parameters": {
            "type": "object",
            "properties": {
                "route": {"type": "string", "enum": ["ui", "weather", "booking"]},
                "city": {"type": "string", "description": "City for a weather request"},
            },
            "required": ["route"],
            "additionalProperties": False,
        },
    },
}
