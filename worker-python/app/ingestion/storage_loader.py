"""Storage loader for fetching policy documents from local disk or S3 into a temp file."""

import asyncio
import shutil
import tempfile
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from pathlib import Path

from app.core.config import settings

ALLOWED_EXTENSIONS = {".pdf", ".docx"}


def resolve_safe_local_path(storage_key: str) -> Path:
    """Resolve storage_key safely inside LOCAL_STORAGE_DIR, preventing path traversal."""
    base_dir = Path(settings.LOCAL_STORAGE_DIR).resolve()
    candidate = (base_dir / storage_key).resolve()

    if candidate == base_dir or not candidate.is_relative_to(base_dir):
        raise ValueError(f"Invalid storage key (path traversal blocked): {storage_key}")

    return candidate


def _copy_local_to_temp(storage_key: str, temp_path: Path) -> None:
    source_path = resolve_safe_local_path(storage_key)
    if not source_path.is_file():
        raise FileNotFoundError(f"Document not found in local storage: {storage_key}")
    shutil.copyfile(source_path, temp_path)


def _download_s3_to_temp(storage_key: str, temp_path: Path) -> None:
    import boto3

    s3_client = boto3.client(
        "s3",
        region_name=settings.AWS_REGION,
        endpoint_url=settings.AWS_ENDPOINT_URL,
    )
    s3_client.download_file(settings.S3_BUCKET_NAME, storage_key, str(temp_path))


@asynccontextmanager
async def fetch_document_to_tempfile(storage_key: str) -> AsyncIterator[Path]:
    """Download or copy a document into a temporary file and clean it up on exit."""
    suffix = Path(storage_key).suffix.lower()
    if suffix not in ALLOWED_EXTENSIONS:
        raise ValueError(f"Unsupported document extension: {suffix}")

    with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as tmp_file:
        temp_path = Path(tmp_file.name)

    try:
        if settings.STORAGE_DRIVER == "s3":
            await asyncio.to_thread(_download_s3_to_temp, storage_key, temp_path)
        else:
            await asyncio.to_thread(_copy_local_to_temp, storage_key, temp_path)
        yield temp_path
    finally:
        temp_path.unlink(missing_ok=True)
