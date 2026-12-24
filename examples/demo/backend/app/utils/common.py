from typing import Any

from pydantic import TypeAdapter, ValidationError
from pydantic.alias_generators import to_camel


def unfold(obj):
    """
    Unfold the given object.
    Args:
        obj: The object to unfold.
    Returns:
        The unfolded object.
    """
    if hasattr(obj, "model_dump"):
        return obj.model_dump()
    if hasattr(obj, "to_dict"):
        return obj.to_dict()
    if hasattr(obj, "__dict__"):
        return obj.__dict__
    return str(obj)


def convert_to_camel(obj):
    """
    Convert the given object to camel case.
    Args:
        obj: The object to convert.
    Returns:
        The object converted to camel case.
    """
    if isinstance(obj, dict):
        return {to_camel(k): convert_to_camel(v) for k, v in obj.items()}
    elif isinstance(obj, list):
        return [convert_to_camel(v) for v in obj]
    else:
        return obj


def is_valid_model(model_class: Any, data: dict) -> bool:
    """
    Validate if the given data is valid for the given model class or type.
    Args:
        model_class: The model class or type to validate against.
        data: The data to validate.
    Returns:
        True if the data is valid, False otherwise.
    """
    try:
        TypeAdapter(model_class).validate_python(data)
        return True
    except ValidationError:
        return False