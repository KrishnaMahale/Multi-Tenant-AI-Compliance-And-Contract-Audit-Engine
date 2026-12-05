"""Pydantic BaseSettings configuration for worker-python."""

from functools import lru_cache
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Typed runtime configuration loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    DATABASE_URL: str = Field(..., min_length=1)
    INTERNAL_SERVICE_SECRET: str = Field(..., min_length=32)
    STORAGE_DRIVER: Literal["local", "s3"] = "local"
    LOCAL_STORAGE_DIR: str = "../gateway-node/local_storage"
    AWS_REGION: str = "us-east-1"
    AWS_ENDPOINT_URL: str | None = None
    S3_BUCKET_NAME: str = "clauseguard-documents"
    EMBEDDING_MODEL_NAME: str = "BAAI/bge-small-en-v1.5"
    EMBEDDING_DIM: int = 384
    REDIS_URL: str = "redis://localhost:6379"
    QUEUE_DRIVER: Literal["redis", "sqs"] = "redis"
    SQS_QUEUE_URL: str | None = None
    LLM_PROVIDER: Literal["google", "openai"] = "google"
    GOOGLE_API_KEY: str | None = None
    OPENAI_API_KEY: str | None = None
    LLM_MODEL: str = "gemini-2.5-flash"
    LLM_TEMPERATURE: float = 0.0
    LOG_LEVEL: str = "INFO"

    @field_validator("DATABASE_URL", mode="before")
    @classmethod
    def normalize_database_url(cls, value: str) -> str:
        """Normalize postgresql:// URLs to use the async psycopg driver."""
        if isinstance(value, str):
            if value.startswith("postgresql+psycopg://"):
                return value
            if value.startswith("postgresql://"):
                return value.replace("postgresql://", "postgresql+psycopg://", 1)
            if value.startswith("postgres://"):
                return value.replace("postgres://", "postgresql+psycopg://", 1)
        return value


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings instance."""
    return Settings()


settings: Settings = get_settings()
