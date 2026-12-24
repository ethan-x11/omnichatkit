import re
from contextlib import asynccontextmanager
from urllib.parse import urlsplit

from httpx import AsyncClient, Timeout
from openai import AsyncOpenAI
from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator

from app.core.config import get_settings


class Provider(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    url: str = Field(max_length=1024)
    model: str = Field(default="", max_length=256)
    key: SecretStr = SecretStr("")

    @field_validator("url")
    @classmethod
    def valid_endpoint(cls, value: str) -> str:
        url = urlsplit(value)
        local = url.hostname in ("localhost", "127.0.0.1", "::1")
        if not url.hostname or url.username is not None or url.query or url.fragment or "\\" in value:
            raise ValueError("Expected a base URL without credentials or query parameters")
        if url.scheme != "https" and not (local and url.scheme == "http"):
            raise ValueError("Use HTTPS for remote providers")
        return value.rstrip("/")

    @classmethod
    def default(cls):
        s = get_settings()
        return cls(url=s.openai_base_url, model=s.openai_model, key=s.openai_api_key)


@asynccontextmanager
async def client(provider: Provider, timeout: float = 60):
    async with AsyncClient(timeout=Timeout(timeout, connect=4), follow_redirects=False,
                           trust_env=False) as http:
        async with AsyncOpenAI(base_url=provider.url, api_key=provider.key.get_secret_value() or "local",
                               http_client=http, max_retries=0, timeout=timeout) as api:
            yield api


GEMMA_4 = re.compile(r"(?:^|/)gemma-?4(?:[-.:]|$)", re.I)


def with_thinking(state: dict, messages: list[dict]):
    """Return the messages and options that switch thinking. None keeps the model's own default."""
    thinking, url = state.get("thinking"), state["api"].base_url
    if thinking is None:
        return messages, {}
    # LM Studio starts Gemma 4's thinking on a marker at the top of the system turn.
    # Ollama and hosted APIs use the setting. Only Ollama's default port tells it apart here.
    marked = GEMMA_4.search(state["model"]) and url.scheme == "http" and url.port != 11434
    if not thinking or not marked:
        return messages, {"reasoning_effort": "high" if thinking else "none"}
    first, *rest = messages
    return [{**first, "content": "<|think|>\n" + first["content"]}, *rest], {}


def thought(part) -> str:
    # LM Studio and Ollama use different names for the same thing.
    return getattr(part, "reasoning_content", None) or getattr(part, "reasoning", None) or ""


async def discover(provider: Provider):
    async with client(provider, 6) as api:
        return [model.id for model in (await api.models.list()).data or []][:200]
