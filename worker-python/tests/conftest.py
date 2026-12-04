"""Pytest configuration providing required environment defaults for unit tests."""

import os

os.environ.setdefault(
    "DATABASE_URL",
    "postgresql://postgres:postgres@localhost:5432/compliance_audit_test",
)
os.environ.setdefault(
    "INTERNAL_SERVICE_SECRET",
    "test-internal-service-secret-at-least-32-chars",
)
