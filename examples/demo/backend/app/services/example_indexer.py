import asyncio
import logging
import re
from collections import Counter

from app.agents.a2ui.catalog import EXAMPLES
from app.core.config import get_settings
from app.utils.llm_factory import Provider, client

logger = logging.getLogger(__name__)
collection = None
descriptions = {k: f"{item['name']} {item['description']}" for k, item in EXAMPLES.items()}


def words(text):
    return set(re.findall(r"[a-z]{3,}", text.lower()))


# How many examples use a word. "weather" says more about a request than "card".
common = Counter(word for text in descriptions.values() for word in words(text))


async def embed(texts):
    s = get_settings()
    provider = Provider(url=s.embedding_base_url, model=s.embedding_model, key=s.embedding_api_key)
    async with client(provider, 8) as api:
        result = await api.embeddings.create(model=provider.model, input=texts)
        return [item.embedding for item in result.data]


async def init_index():
    global collection
    if not get_settings().embedding_model:
        return
    try:
        import chromadb
        vectors = await embed(list(descriptions.values()))
        def build():
            index = chromadb.EphemeralClient().get_or_create_collection("a2ui-v1", embedding_function=None)
            index.upsert(ids=list(descriptions), embeddings=vectors)
            return index
        collection = await asyncio.to_thread(build)
    except Exception as exc:
        logger.warning("Optional index unavailable (%s), using keyword search", type(exc).__name__)


async def search(query):
    if collection is not None:
        try:
            results = await asyncio.to_thread(collection.query, query_embeddings=await embed([query]), n_results=1)
            return results["ids"][0][0]
        except Exception as exc:
            logger.warning("Vector query failed (%s), using keyword search", type(exc).__name__)
    wanted = words(query)
    return max(descriptions, key=lambda k: sum(1 / common[word] for word in wanted & words(descriptions[k])))
