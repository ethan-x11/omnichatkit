"""Check the official fixtures against the same offline validator as live inference."""
from app.agents.a2ui.catalog import DASHBOARD, EXAMPLES, validate

if __name__ == "__main__":
    for example in EXAMPLES.values():
        validate(example["messages"])
    validate(DASHBOARD)
    print(f"Checked {len(EXAMPLES)} Basic Catalog examples and the analytics dashboard.")
