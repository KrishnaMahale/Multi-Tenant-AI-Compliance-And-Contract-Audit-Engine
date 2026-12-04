"""Structure-preserving document chunking using Docling's HybridChunker."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
from typing import TYPE_CHECKING

from app.core.config import settings

if TYPE_CHECKING:
    from docling.datamodel.document import DoclingDocument


@dataclass(frozen=True)
class ParsedChunk:
    """Typed representation of a structure-preserving document chunk."""

    chunk_index: int
    section_path: str | None
    content: str
    contextualized_text: str
    page_numbers: list[int]


def _extract_page_numbers(chunk: object) -> list[int]:
    pages: set[int] = set()
    meta = getattr(chunk, "meta", None)
    if meta is None:
        return []

    doc_items = getattr(meta, "doc_items", None) or []
    for item in doc_items:
        prov_list = getattr(item, "prov", None) or []
        for prov in prov_list:
            page_no = getattr(prov, "page_no", None)
            if isinstance(page_no, int):
                pages.add(page_no)

    return sorted(pages)


def chunk_document(doc: DoclingDocument) -> list[ParsedChunk]:
    """Split a DoclingDocument into contextualized chunks preserving heading hierarchy."""
    from docling.chunking import HybridChunker

    chunker = HybridChunker(
        tokenizer=settings.EMBEDDING_MODEL_NAME,
        max_tokens=512,
        merge_peers=True,
    )

    parsed_chunks: list[ParsedChunk] = []
    for index, chunk in enumerate(chunker.chunk(dl_doc=doc)):
        headings = getattr(chunk.meta, "headings", None) or []
        section_path = " > ".join(str(h) for h in headings) if headings else None
        contextualized_text = chunker.contextualize(chunk=chunk)
        page_numbers = _extract_page_numbers(chunk)

        parsed_chunks.append(
            ParsedChunk(
                chunk_index=index,
                section_path=section_path,
                content=chunk.text,
                contextualized_text=contextualized_text,
                page_numbers=page_numbers,
            )
        )

    return parsed_chunks


async def chunk_document_async(doc: DoclingDocument) -> list[ParsedChunk]:
    """Run HybridChunker in a worker thread to avoid blocking the event loop."""
    return await asyncio.to_thread(chunk_document, doc)
