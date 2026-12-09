# ClauseGuard — Multi-Tenant AI Compliance & Contract Audit Engine

A production-grade polyglot monorepo for multi-tenant AI contract compliance auditing, combining a **Node.js/TypeScript API Gateway** (`gateway-node`), a **Python/FastAPI AI Worker** (`worker-python`), and a **React/TypeScript Dashboard** (`frontend-react`) backed by **PostgreSQL (`pgvector`)** and **Redis**.

---

## Architectural Flow Overview

1. **Tenant Onboarding & Authentication (`gateway-node`)**
   - Organizations register via `POST /api/v1/auth/register-tenant` (creating a `Tenant` and initial `ADMIN` user inside a Prisma transaction) and authenticate via tenant-scoped HS256 JWTs (`POST /api/v1/auth/login`).
   - Protected routes enforce `authenticate` -> `tenantContext` (DB active-user check) -> `authorize(...roles)` (`ADMIN`, `AUDITOR`, `VIEWER`).
2. **Two-Phase Document Upload & Storage Port (`gateway-node`)**
   - Clients request a signed `PUT` URL (`POST /api/v1/policies/upload-url` or `/api/v1/contracts/upload-url`), stream the PDF/DOCX binary directly to local HMAC-signed storage or AWS S3, and confirm (`POST .../confirm`).
   - Confirmed policy documents enqueue a `POLICY_INGEST` job onto Redis (`LPUSH`) or AWS SQS, protected by an atomic Redis Lua `ZSET` sliding-window rate limiter.
3. **Layout-Aware Ingestion & Hybrid RAG (`worker-python`)**
   - The `JobConsumer` parses policies with `Docling` (`do_table_structure=True`), chunks with `HybridChunker`, embeds via `BAAI/bge-small-en-v1.5`, and atomically replaces tenant-scoped rows in `policy_chunks` (`pgvector` HNSW + generated `tsvector` GIN index).
4. **Parallel LCEL Audit, Citation Guard & Live SSE Streaming**
   - Triggering `POST /api/v1/audits` (with `Idempotency-Key`) enqueues a `CONTRACT_AUDIT` job.
   - `ContractAuditOrchestrator` executes 3 parallel hybrid retrievals and `RunnableParallel` LCEL domain chains (`DATA_PRIVACY`, `SLA`, `LIABILITY`) using `ChatGoogleGenerativeAI` (`method="json_schema"`).
   - `verify_and_enrich_findings` deterministically validates every cited `policy_chunk_id` against PostgreSQL `policy_chunks` scoped to `tenant_id`, stripping hallucinated or cross-tenant UUIDs before persisting `audit_findings`.
   - Real-time stage updates (`PARSING_CONTRACT` -> `RETRIEVING_POLICIES` -> `AUDITING_CLAUSES` -> `VERIFYING_CITATIONS` -> `COMPLETED`) stream over `GET /api/v1/audits/:id/stream` via Redis Pub/Sub.

---

## Key Backend & AI Engineering Highlights

- **Zero-Trust Multi-Tenant Isolation**: Every table carries a non-nullable `tenant_id` foreign key (`onDelete: Cascade`) with tenant-leading composite indexes; every Prisma query, `pgvector` HNSW/GIN CTE, Redis key, and SSE channel is strictly scoped to `tenant_id`.
- **Deterministic Citation Guard**: LLMs cannot fabricate policy citations; every `policy_chunk_id` is verified against PostgreSQL before `audit_findings` are saved (`is_verified_citation = true` with authoritative DB `policy_quote`).
- **Hybrid RAG with Reciprocal Rank Fusion (RRF)**: Combines Top-25 dense cosine similarity and Top-25 PostgreSQL `tsvector` full-text search in a single parameterized CTE.
- **Swap-Ready Ports & Adapters**: `StorageProvider` (`LocalStorageAdapter` vs `S3StorageAdapter`) and `QueueProvider` (`RedisQueueAdapter` vs `SqsQueueAdapter`) switch via environment variables with zero business-logic changes.
- **Free-Tier Safe AWS Terraform**: `infra/terraform/` provisions private S3 (7-day lifecycle expiration), SQS + DLQ (20s long polling), `db.t4g.micro` RDS, and ECS Fargate Spot with zero NAT Gateways.

---

## Quickstart (Zero-AWS Local Mode)

1. **Start PostgreSQL (`pgvector`) and Redis**:
   ```bash
   docker compose up -d postgres redis
   ```

2. **Generate sample PDFs**:
   ```bash
   npm run generate:samples
   ```

3. **Start `gateway-node` (Port `4000`)**:
   ```bash
   cd gateway-node
   npm install
   npx prisma migrate dev
   npm run dev
   ```

4. **Start `worker-python` (Port `8000`)**:
   ```bash
   cd worker-python
   pip install -e ".[dev]"
   uvicorn app.main:app --reload --port 8000
   ```

5. **Start `frontend-react` (Port `5173`)**:
   ```bash
   cd frontend-react
   npm install
   npm run dev
   ```

6. **Run the End-to-End Smoke Test**:
   ```bash
   npm run smoke-test
   ```

---

## AWS Emulation Mode (LocalStack S3 + SQS)

1. **Start Postgres, Redis, and LocalStack**:
   ```bash
   docker compose --profile aws up -d
   ```
   `infra/localstack-init.sh` automatically provisions the `clauseguard-documents` S3 bucket (with CORS) and `clauseguard-audit-queue` + `clauseguard-audit-dlq` SQS queues.

2. **Set Storage & Queue Drivers** in both `gateway-node/.env` and `worker-python/.env`:
   ```env
   STORAGE_DRIVER=s3
   QUEUE_DRIVER=sqs
   AWS_REGION=us-east-1
   AWS_ENDPOINT_URL=http://localhost:4566
   AWS_ACCESS_KEY_ID=test
   AWS_SECRET_ACCESS_KEY=test
   S3_BUCKET_NAME=clauseguard-documents
   SQS_QUEUE_URL=http://sqs.us-east-1.localhost.localstack.cloud:4566/000000000000/clauseguard-audit-queue
   ```

---

## Verification & RAG Evaluation Metrics

Run automated unit tests, integration tests, and the offline RAG evaluation suite:

```bash
# Gateway unit & integration tests
cd gateway-node && npm test

# Worker unit tests & offline RAG evaluation
cd worker-python && pytest tests/unit -v && python -m tests.evals.run_evals

# Build all services
npm run build:all
```

| Metric | Offline CI Benchmark | Live Mode Command |
| :--- | :--- | :--- |
| **Total Cases** | `6` | `python -m tests.evals.run_evals --live` |
| **Violation Recall (%)** | `100.00%` | Evaluates against `golden_dataset.json` |
| **Precision (%)** | `100.00%` | Evaluates `FLAGGED` vs `PASS` accuracy |
| **Verified Citation Rate (%)** | `100.00%` | Enforced by `citation_guard.py` |
| **P95 Latency (ms)** | `12.260 ms` | Written to `tests/evals/latest_report.json` |
