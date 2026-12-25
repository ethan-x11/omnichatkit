import json
import logging
import re
from contextlib import asynccontextmanager
from urllib.parse import urlsplit
from uuid import uuid4

from httpx import AsyncClient, Timeout
from json_repair import repair_json
from langchain_core.messages import AIMessageChunk
from langchain_core.messages.tool import tool_call_chunk
from langchain_core.outputs import ChatGenerationChunk
from langchain_openai import ChatOpenAI
from openai import APIError, AsyncOpenAI
from pydantic import BaseModel, ConfigDict, Field, SecretStr, field_validator

from app.core.config import get_settings

logger = logging.getLogger(__name__)
GEMMA_4 = re.compile(r"(?:^|/)gemma-?4(?:[-.:]|$)", re.I)
# OpenAI-compatible addresses. The first two run on this computer and need no key.
PROVIDERS = {
    "ollama": ("Ollama", "http://127.0.0.1:11434/v1"),
    "lmstudio": ("LM Studio", "http://127.0.0.1:1234/v1"),
    "openai": ("OpenAI", "https://api.openai.com/v1"),
    "anthropic": ("Anthropic", "https://api.anthropic.com/v1"),
    "gemini": ("Gemini", "https://generativelanguage.googleapis.com/v1beta/openai"),
    "openrouter": ("OpenRouter", "https://openrouter.ai/api/v1"),
    "groq": ("Groq", "https://api.groq.com/openai/v1"),
    "mistral": ("Mistral", "https://api.mistral.ai/v1"),
    "deepseek": ("DeepSeek", "https://api.deepseek.com/v1"),
    "together": ("Together AI", "https://api.together.ai/v1"),
    "xai": ("xAI", "https://api.x.ai/v1"),
}
LOCAL = ("ollama", "lmstudio")


class Provider(BaseModel):
    # A rejected address can hold a password, so errors must not repeat it.
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True, hide_input_in_errors=True)
    name: str = Field(default="", max_length=64)
    url: str = Field(max_length=1024)
    model: str = Field(default="", max_length=256)
    key: SecretStr = SecretStr("")

    @field_validator("url")
    @classmethod
    def valid_endpoint(cls, value: str) -> str:
        url = urlsplit(value)
        local = url.hostname in ("localhost", "127.0.0.1", "::1")
        if not url.hostname or url.username is not None or url.query or url.fragment or "\\" in value:
            raise ValueError("INFERENCE_BASE_URL must be a web address without credentials or query parameters")
        if url.scheme != "https" and not (local and url.scheme == "http"):
            raise ValueError("INFERENCE_BASE_URL must use HTTPS unless the model runs on this computer")
        return value.rstrip("/")

    @classmethod
    def default(cls):
        """The provider from .env: a known name, or any other one with its own address."""
        s = get_settings()
        given, url = s.inference_provider.strip(), s.inference_base_url.strip()
        slug = re.sub(r"[^a-z0-9]", "", given.lower()) or ("" if url else "ollama")
        name, known = PROVIDERS.get(slug, (given, ""))
        if not (url or known):
            raise ValueError("INFERENCE_PROVIDER is not a known name. Use one of " + ", ".join(PROVIDERS)
                             + ", or set INFERENCE_BASE_URL as well.")
        if not url and slug not in LOCAL and not s.inference_api_key.get_secret_value().strip():
            raise ValueError(f"INFERENCE_API_KEY is missing. {name} needs one.")
        return cls(name=name, url=url or known, model=s.inference_model, key=s.inference_api_key)

    @property
    def label(self) -> str:
        return self.name or urlsplit(self.url).netloc

    @property
    def marks_thinking(self) -> bool:
        """LM Studio starts Gemma 4's thinking on a marker. Ollama and hosted APIs use a setting."""
        url = urlsplit(self.url)
        # Without a name, only Ollama's default port tells the two apart.
        studio = self.name == "LM Studio" or not self.name and url.scheme == "http" and url.port != 11434
        return studio and bool(GEMMA_4.search(self.model))


def http_client(timeout: float):
    return AsyncClient(timeout=Timeout(timeout, connect=4), follow_redirects=False, trust_env=False)


@asynccontextmanager
async def client(provider: Provider, timeout: float = 60):
    async with http_client(timeout) as http:
        async with AsyncOpenAI(base_url=provider.url, api_key=provider.key.get_secret_value() or "local",
                               http_client=http, max_retries=0, timeout=timeout) as api:
            yield api


def arguments(text: str) -> str:
    """The browser stops a reply on malformed arguments. Repair them, or let the tool explain what is missing."""
    try:
        value = repair_json(text or "{}", return_objects=True)
        return json.dumps(value if isinstance(value, dict) else {}, allow_nan=False)
    except (ValueError, RecursionError):
        return "{}"


def piece(content="", info=None, **fields):
    return ChatGenerationChunk(message=AIMessageChunk(content=content, **fields), generation_info=info)


class ChatModel(ChatOpenAI):
    """ChatOpenAI for local and hosted servers, with a stream that the AG-UI endpoint can follow.

    LangChain drops the thinking text. The endpoint reads one kind of content from each chunk, so
    text, thoughts, tool names and arguments each get their own.
    """
    marks_thinking: bool = False

    def _convert_chunk_to_generation_chunk(self, chunk, *args, **kwargs):
        result = super()._convert_chunk_to_generation_chunk(chunk, *args, **kwargs)
        choices = chunk.get("choices")
        if result and choices and (idea := thought(choices[0].get("delta") or {})):
            result.message.additional_kwargs["reasoning_content"] = idea
        return result

    async def _astream(self, *args, **kwargs):
        calls, slots, info, late = [], {}, {}, ""
        try:
            async for chunk in super()._astream(*args, **kwargs):
                message = chunk.message
                info.update(chunk.generation_info or {})
                idea = message.additional_kwargs.get("reasoning_content")
                if idea and not calls:
                    yield piece(additional_kwargs={"reasoning_content": idea})
                if message.content and calls:
                    late += message.content
                elif message.content:
                    yield piece(message.content)
                for part in message.tool_call_chunks:
                    call = slots.get(part["index"])
                    # Some servers number every call 0. A new name with a new ID is another call.
                    if not call or (part["name"] and part["id"] != call["key"]):
                        call = slots[part["index"]] = {"key": part["id"], "name": "", "args": "", "id": "call_"+uuid4().hex}
                        calls.append(call)
                    call["name"] += part["name"] or ""
                    call["args"] += part["args"] or ""
                    # Announce the first call at once. A large interface takes a while to write.
                    if call is calls[0] and call["name"] and not call.get("announced"):
                        call["announced"] = True
                        yield piece(tool_call_chunks=[tool_call_chunk(name=call["name"], args="", id=call["id"], index=0)])
        except APIError as exc:
            # LM Studio stops here when it cannot read the arguments that the model wrote. The call was
            # announced already, so finish it as a malformed one. The model hears about it and can try again.
            if not (calls and calls[0].get("announced")):
                raise
            logger.warning("Tool call stopped early (%s)", type(exc).__name__)
            calls[-1]["args"] = ""
        for index, call in enumerate(calls):
            if index:
                yield piece(tool_call_chunks=[tool_call_chunk(name=call["name"], args="", id=call["id"], index=index)])
            yield piece(tool_call_chunks=[tool_call_chunk(name=None, args=arguments(call["args"]), id=None, index=index)])
        if late.strip():
            yield piece(late)
        yield piece(info=info)


@asynccontextmanager
async def chat_model(provider: Provider, timeout: float):
    async with http_client(timeout) as http:
        yield ChatModel(model=provider.model, base_url=provider.url, api_key=provider.key.get_secret_value() or "local",
                        http_async_client=http, max_retries=0, timeout=timeout, stream_chunk_timeout=timeout,
                        use_responses_api=False, openai_proxy=None, streaming=True, marks_thinking=provider.marks_thinking)


def with_thinking(llm: ChatModel, thinking: bool | None, messages: list):
    """Return the messages and options that switch thinking. None keeps the model's own default."""
    if thinking is None:
        return messages, {}
    if not thinking or not llm.marks_thinking:
        return messages, {"reasoning_effort": "high" if thinking else "none"}
    first, *rest = messages
    return [first.model_copy(update={"content": "<|think|>\n" + first.content}), *rest], {}


def thought(delta: dict) -> str:
    # LM Studio and Ollama use different names for the same thing.
    return delta.get("reasoning_content") or delta.get("reasoning") or ""


async def discover(provider: Provider):
    async with client(provider, 6) as api:
        # Gemini lists "models/name" and accepts the name alone.
        return [model.id.removeprefix("models/") for model in (await api.models.list()).data or []]
