# Multi-Tenant AI Compliance & Contract Audit Engine

A production-grade polyglot monorepo for multi-tenant AI contract compliance auditing, combining a Node.js/TypeScript API Gateway (`gateway-node`) and a Python/FastAPI AI Worker (`worker-python`) backed by PostgreSQL + `pgvector` and Redis.

## System Overview & Service Boundaries

- **`gateway-node/`** (Node.js + TypeScript + Express + Prisma + Redis):
  - Public-facing API Gateway (`/api/v1/*`).
  - Handles multi-tenant JWT authentication, RBAC (`ADMIN`, `AUDITOR`, `VIEWER`), strict `tenantId` isolation, atomic Redis sliding-window rate limiting, two-phase document uploads (Local HMAC-signed disk or AWS S3 presigned URLs), job queueing (`Redis` / `SQS`), and real-time Server-Sent Events (`GET /api/v1/audits/:id/stream`) via Redis Pub/Sub.
- **`worker-python/`** (Python 3.11+ + FastAPI + Docling + LangChain + SQLAlchemy Async):
  - Internal AI & document-processing worker (`/internal/v1/*` + background `JobConsumer`).
  - Parses PDF/DOCX documents with layout-aware `Docling` + `HybridChunker`, indexes tenant-isolated embeddings into `pgvector` + `tsvector` with Reciprocal Rank Fusion (RRF), runs parallel LangChain LCEL domain audit chains (`DATA_PRIVACY`, `SLA`, `LIABILITY`), and enforces deterministic DB citation verification before persisting `audit_findings`.
- **`infra/`**:
  - Local `docker-compose.yml` (`pgvector/pg16`, `redis:7-alpine`, optional `--profile aws` LocalStack) and free-tier-safe Terraform (`infra/terraform/`).

## End-to-End Request Flow

1. **Tenant & Auth**: `POST /api/v1/auth/register-tenant` provisions a tenant and `ADMIN` user; `POST /api/v1/auth/login` issues a tenant-scoped JWT.
2. **Policy Ingestion**:
   - `POST /api/v1/policies/upload-url` creates a `PENDING_UPLOAD` record and returns a signed `PUT` URL.
   - Client uploads the PDF/DOCX directly to storage, then calls `POST /api/v1/policies/:id/confirm`.
   - `gateway-node` marks the policy `UPLOADED` and enqueues a `POLICY_INGEST` job.
   - `worker-python` parses, chunks, embeds (`BAAI/bge-small-en-v1.5`), and indexes chunks into `policy_chunks` (`INDEXED`).
3. **Contract Audit & Live SSE Progress**:
   - Client uploads a contract via `/api/v1/contracts/upload-url` + `/:id/confirm`, then triggers `POST /api/v1/audits` (with `Idempotency-Key` support).
   - Client streams real-time progress via `GET /api/v1/audits/:id/stream` (`PARSING_CONTRACT` -> `RETRIEVING_POLICIES` -> `AUDITING_CLAUSES` -> `VERIFYING_CITATIONS` -> `COMPLETED`).
   - Client fetches structured findings and verified policy citations via `GET /api/v1/audits/:id`.

## Local Quickstart (Zero-AWS Mode)

1. **Start PostgreSQL (`pgvector`) and Redis**:
   ```bash
   docker compose up -d postgres redis
   ```

2. **Configure environment variables**:
   Copy `.env.example` to `.env` in `gateway-node/` and `worker-python/` and set `DATABASE_URL`, `JWT_SECRET`, `INTERNAL_SERVICE_SECRET`, and `GOOGLE_API_KEY` (or `OPENAI_API_KEY`).

3. **Run `gateway-node`**:
   ```bash
   cd gateway-node
   npm install
   npx prisma migrate dev
   npm run dev
   ```

4. **Run `worker-python`**:
   ```bash
   cd worker-python
   pip install -e ".[dev]"
   uvicorn app.main:app --reload --port 8000
   ```

## Environment Variable Reference

| Variable | Service | Default | Description |
| :--- | :--- | :--- | :--- |
| `DATABASE_URL` | Both | — | PostgreSQL connection string |
| `REDIS_URL` | Both | `redis://localhost:6379` | Redis URL for rate limiting, queues, and Pub/Sub |
| `JWT_SECRET` | `gateway-node` | — | HS256 signing secret (min 32 chars) |
| `INTERNAL_SERVICE_SECRET` | Both | — | Shared secret for `X-Internal-Service-Key` (min 32 chars) |
| `STORAGE_DRIVER` | Both | `local` | `local` (HMAC disk) or `s3` |
| `QUEUE_DRIVER` | Both | `redis` | `redis` (`LPUSH`/`BRPOP`) or `sqs` |
| `LLM_PROVIDER` | `worker-python` | `google` | `google` (`ChatGoogleGenerativeAI`) or `openai` |
| `GOOGLE_API_KEY` | `worker-python` | — | Gemini API key |
| `LLM_MODEL` | `worker-python` | `gemini-2.5-flash` | Structured-output LLM model |

## Testing & RAG Evaluation Metrics

Run automated checks:
```bash
# gateway-node unit & integration tests
cd gateway-node && npm test

# worker-python unit tests & offline RAG evals
cd worker-python && pytest tests/unit -v && python -m tests.evals.run_evals
```

Paste the latest metrics from `worker-python/tests/evals/latest_report.json` below:

```json
{
  "mode": "offline",
  "metrics": {
    "total_cases": 6,
    "violation_recall_pct": 100.0,
    "precision_pct": 100.0,
    "verified_citation_rate_pct": 100.0,
    "p95_latency_ms": 0.0
  }
}
```
