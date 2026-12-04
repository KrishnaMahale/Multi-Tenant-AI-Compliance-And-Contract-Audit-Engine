"""Lazy-loaded HuggingFace sentence-transformer embeddings wrapper."""

import asyncio
from functools import lru_cache

from langchain_huggingface import HuggingFaceEmbeddings

from app.core.config import settings


@lru_cache(maxsize=1)
def get_embedding_model() -> HuggingFaceEmbeddings:
    """Lazily instantiate and cache the singleton HuggingFaceEmbeddings model."""
    return HuggingFaceEmbeddings(
        model_name=settings.EMBEDDING_MODEL_NAME,
        encode_kwargs={"normalize_embeddings": True},
    )


async def embed_documents(texts: list[str]) -> list[list[float]]:
    """Compute normalized embeddings for a batch of document chunks off the event loop."""
    if not texts:
        return []
    model = get_embedding_model()
    return await asyncio.to_thread(model.embed_documents, texts)


async def embed_query(text: str) -> list[float]:
    """Compute a normalized embedding for a single query string off the event loop."""
    model = get_embedding_model()
    return await asyncio.to_thread(model.embed_query, text)
