"""Lazy-loaded HuggingFace sentence-transformer embeddings wrapper."""

from __future__ import annotations

import asyncio
from functools import lru_cache
from typing import TYPE_CHECKING

from app.core.config import settings

if TYPE_CHECKING:
    from langchain_huggingface import HuggingFaceEmbeddings


@lru_cache(maxsize=1)
def get_embedding_model() -> HuggingFaceEmbeddings:
    """Lazily instantiate and cache the singleton HuggingFaceEmbeddings model."""
    from langchain_huggingface import HuggingFaceEmbeddings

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
