"""Layout-aware PDF and DOCX document parser using Docling."""

from __future__ import annotations

import asyncio
from functools import lru_cache
from pathlib import Path
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from docling.datamodel.document import DoclingDocument
    from docling.document_converter import DocumentConverter


@lru_cache(maxsize=1)
def get_document_converter() -> DocumentConverter:
    """Create and cache a Docling DocumentConverter with table structure enabled and OCR disabled."""
    from docling.datamodel.base_models import InputFormat
    from docling.datamodel.pipeline_options import PdfPipelineOptions
    from docling.document_converter import DocumentConverter, PdfFormatOption

    pdf_options = PdfPipelineOptions(
        do_ocr=False,
        do_table_structure=True,
    )
    return DocumentConverter(
        format_options={
            InputFormat.PDF: PdfFormatOption(pipeline_options=pdf_options),
        }
    )


def parse_document(file_path: Path) -> DoclingDocument:
    """Convert a PDF or DOCX file into a structured DoclingDocument."""
    converter = get_document_converter()
    result = converter.convert(source=str(file_path))
    return result.document


async def parse_document_async(file_path: Path) -> DoclingDocument:
    """Run Docling conversion in a worker thread to avoid blocking the event loop."""
    return await asyncio.to_thread(parse_document, file_path)
