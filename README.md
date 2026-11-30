# Multi-Tenant AI Compliance & Contract Audit Engine

A polyglot monorepo for a multi-tenant AI contract compliance audit platform.

## Architecture & Service Boundaries

- **`gateway-node/`** (Node.js + TypeScript + Express + Prisma):
  - Public-facing API Gateway.
  - Handles authentication (JWT), RBAC authorization, multi-tenant isolation, request validation, file/storage orchestration, and audit job lifecycle (including SSE streaming).
  - Delegates heavy document parsing, vector retrieval, and AI compliance auditing to `worker-python`.

- **`worker-python/`** (Python + FastAPI + LangChain + Docling):
  - Internal AI & document-processing worker.
  - Handles layout-aware PDF parsing (Docling), structure-preserving chunking, tenant-filtered hybrid RAG retrieval (PGVector + full-text), parallel LCEL compliance chains, and deterministic citation verification.

- **`docs/`**:
  - Cross-service specifications, including [api-contracts.md](./docs/api-contracts.md) for Node ↔ Python JSON payloads.
