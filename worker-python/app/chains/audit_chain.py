"""Parallel LangChain LCEL contract audit orchestrator."""

from __future__ import annotations

import asyncio
from collections.abc import Sequence
from typing import TYPE_CHECKING, Any
from uuid import UUID

from sqlalchemy import text

from app.chains.citation_guard import verify_and_enrich_findings
from app.chains.llm_factory import get_structured_audit_llm
from app.core.events import AuditProgressPublisher
from app.ingestion.chunker import ParsedChunk, chunk_document_async
from app.ingestion.parser import parse_document_async
from app.ingestion.storage_loader import fetch_document_to_tempfile
from app.rag.embeddings import embed_query
from app.rag.vector_store import RetrievedPolicyChunk, hybrid_search
from app.schemas.audit_contract import RunAuditRequest, RunAuditResponse
from app.schemas.findings import DomainAuditResult, FindingItem, VerifiedFinding

if TYPE_CHECKING:
    from sqlalchemy.ext.asyncio import AsyncSession

MAX_CONTRACT_CHARS = 32_000

DOMAIN_QUERIES: dict[str, str] = {
    "DATA_PRIVACY": "GDPR, PII, encryption, data retention, breach notice",
    "SLA": "uptime, response time, support credits, termination for breach",
    "LIABILITY": "indemnification, liability cap, IP infringement, governing law",
}

SEVERITY_WEIGHTS: dict[str, float] = {
    "CRITICAL": 35.0,
    "HIGH": 20.0,
    "MEDIUM": 10.0,
    "LOW": 3.0,
}


def calculate_risk_score(
    findings: Sequence[VerifiedFinding | FindingItem],
) -> float:
    """Compute overall risk score (0.0 - 100.0) from FLAGGED and MISSING findings."""
    total = 0.0
    for finding in findings:
        if finding.status in ("FLAGGED", "MISSING"):
            total += SEVERITY_WEIGHTS.get(finding.severity, 0.0)
    return min(total, 100.0)


def format_contract_sections(chunks: list[ParsedChunk]) -> str:
    """Group contract chunks by section headings and truncate to context budget."""
    sections: list[str] = []
    current_heading: str | None = None

    for chunk in chunks:
        heading = chunk.section_path or "General"
        if heading != current_heading:
            sections.append(f"\n### {heading}\n")
            current_heading = heading
        sections.append(chunk.content)

    combined = "\n".join(sections).strip()
    if len(combined) > MAX_CONTRACT_CHARS:
        return combined[:MAX_CONTRACT_CHARS] + "\n...[TRUNCATED]"
    return combined


def format_policy_context(chunks: list[RetrievedPolicyChunk]) -> str:
    """Format retrieved policy chunks with explicit CHUNK_ID tags for LLM citation."""
    if not chunks:
        return "No relevant policy clauses found."

    lines: list[str] = []
    for chunk in chunks:
        section = chunk.section_path or "General"
        lines.append(f"[CHUNK_ID: {chunk.chunk_id}] {section}: {chunk.content}")
    return "\n\n".join(lines)


class ContractAuditOrchestrator:
    """Coordinates contract parsing, parallel policy retrieval, LCEL audit, and persistence."""

    def __init__(
        self,
        session: AsyncSession,
        publisher: AuditProgressPublisher | None = None,
    ) -> None:
        self._session = session
        self._publisher = publisher or AuditProgressPublisher()

    async def _retrieve_domain_policies(
        self, tenant_id: str
    ) -> dict[str, list[RetrievedPolicyChunk]]:
        domain_names = list(DOMAIN_QUERIES.keys())
        embeddings = await asyncio.gather(
            *(embed_query(DOMAIN_QUERIES[d]) for d in domain_names)
        )

        results: dict[str, list[RetrievedPolicyChunk]] = {}
        for domain, query_embedding in zip(domain_names, embeddings, strict=True):
            results[domain] = await hybrid_search(
                session=self._session,
                tenant_id=tenant_id,
                query_text=DOMAIN_QUERIES[domain],
                query_embedding=query_embedding,
                top_k=6,
            )
        return results

    def _build_domain_chain(self, domain: str) -> Any:
        from langchain_core.prompts import ChatPromptTemplate

        llm = get_structured_audit_llm()
        prompt = ChatPromptTemplate.from_messages(
            [
                (
                    "system",
                    "You are a strict enterprise legal compliance auditor for the "
                    "{domain} domain.\n"
                    "Evaluate the vendor contract clauses ONLY against the provided "
                    "tenant policy chunks.\n"
                    "For every finding, set clause_category='{domain}', quote the "
                    "relevant contract text in contract_quote, and cite the exact "
                    "CHUNK_ID UUID from the policy context in policy_chunk_id (or null "
                    "if no policy chunk applies). Never invent or guess UUIDs.",
                ),
                (
                    "human",
                    "=== TENANT POLICY CHUNKS ({domain}) ===\n{policy_context}\n\n"
                    "=== VENDOR CONTRACT ===\n{contract_text}",
                ),
            ]
        )
        return prompt.partial(domain=domain) | llm

    async def run(self, request: RunAuditRequest) -> RunAuditResponse:
        """Execute the end-to-end compliance audit and persist verified findings."""
        from langchain_core.runnables import RunnableLambda, RunnableParallel

        tenant_id_str = str(request.tenant_id)
        audit_job_id_str = str(request.audit_job_id)

        await self._publisher.publish(
            tenant_id=tenant_id_str,
            audit_job_id=audit_job_id_str,
            stage="PARSING_CONTRACT",
            progress_pct=20,
            message="Parsing vendor contract layout and clauses",
        )

        async with fetch_document_to_tempfile(request.storage_key) as temp_path:
            doc = await parse_document_async(temp_path)
            contract_chunks = await chunk_document_async(doc)

        contract_text = format_contract_sections(contract_chunks)

        await self._publisher.publish(
            tenant_id=tenant_id_str,
            audit_job_id=audit_job_id_str,
            stage="RETRIEVING_POLICIES",
            progress_pct=45,
            message="Retrieving relevant tenant compliance policies",
        )
        domain_policies = await self._retrieve_domain_policies(tenant_id_str)

        parallel_chain = RunnableParallel(
            data_privacy=(
                RunnableLambda(
                    lambda inp: {
                        "policy_context": inp["data_privacy_context"],
                        "contract_text": inp["contract_text"],
                    }
                )
                | self._build_domain_chain("DATA_PRIVACY")
            ),
            sla=(
                RunnableLambda(
                    lambda inp: {
                        "policy_context": inp["sla_context"],
                        "contract_text": inp["contract_text"],
                    }
                )
                | self._build_domain_chain("SLA")
            ),
            liability=(
                RunnableLambda(
                    lambda inp: {
                        "policy_context": inp["liability_context"],
                        "contract_text": inp["contract_text"],
                    }
                )
                | self._build_domain_chain("LIABILITY")
            ),
        )

        await self._publisher.publish(
            tenant_id=tenant_id_str,
            audit_job_id=audit_job_id_str,
            stage="AUDITING_CLAUSES",
            progress_pct=75,
            message="Evaluating contract clauses across privacy, SLA, and liability domains",
        )

        raw_results: dict[str, DomainAuditResult] = await parallel_chain.ainvoke(
            {
                "data_privacy_context": format_policy_context(
                    domain_policies["DATA_PRIVACY"]
                ),
                "sla_context": format_policy_context(domain_policies["SLA"]),
                "liability_context": format_policy_context(
                    domain_policies["LIABILITY"]
                ),
                "contract_text": contract_text,
            }
        )

        all_findings: list[FindingItem] = []
        for branch_key in ("data_privacy", "sla", "liability"):
            branch_result = raw_results.get(branch_key)
            if branch_result is not None:
                all_findings.extend(branch_result.findings)

        await self._publisher.publish(
            tenant_id=tenant_id_str,
            audit_job_id=audit_job_id_str,
            stage="VERIFYING_CITATIONS",
            progress_pct=90,
            message="Verifying cited policy chunks against database",
        )

        verified_findings = await verify_and_enrich_findings(
            session=self._session,
            tenant_id=request.tenant_id,
            findings=all_findings,
        )

        overall_risk_score = calculate_risk_score(verified_findings)
        flagged_count = sum(
            1 for f in verified_findings if f.status in ("FLAGGED", "MISSING")
        )
        summary = (
            f"Completed audit across DATA_PRIVACY, SLA, and LIABILITY: "
            f"{len(verified_findings)} findings evaluated, "
            f"{flagged_count} flagged or missing, "
            f"overall risk score {overall_risk_score:.1f}/100."
        )

        await self._session.execute(
            text(
                """
                DELETE FROM audit_findings
                WHERE tenant_id = CAST(:tenant_id AS uuid)
                  AND audit_job_id = CAST(:audit_job_id AS uuid)
                """
            ),
            {
                "tenant_id": tenant_id_str,
                "audit_job_id": audit_job_id_str,
            },
        )

        if verified_findings:
            insert_sql = text(
                """
                INSERT INTO audit_findings (
                    id,
                    tenant_id,
                    audit_job_id,
                    clause_category,
                    status,
                    severity,
                    contract_quote,
                    policy_chunk_id,
                    policy_quote,
                    reasoning,
                    recommendation,
                    is_verified_citation
                )
                VALUES (
                    gen_random_uuid(),
                    CAST(:tenant_id AS uuid),
                    CAST(:audit_job_id AS uuid),
                    :clause_category,
                    CAST(:status AS "FindingStatus"),
                    CAST(:severity AS "FindingSeverity"),
                    :contract_quote,
                    :policy_chunk_id,
                    :policy_quote,
                    :reasoning,
                    :recommendation,
                    :is_verified_citation
                )
                """
            )
            rows = [
                {
                    "tenant_id": tenant_id_str,
                    "audit_job_id": audit_job_id_str,
                    "clause_category": finding.clause_category,
                    "status": finding.status,
                    "severity": finding.severity,
                    "contract_quote": finding.contract_quote,
                    "policy_chunk_id": finding.policy_chunk_id,
                    "policy_quote": finding.policy_quote,
                    "reasoning": finding.reasoning,
                    "recommendation": finding.recommendation,
                    "is_verified_citation": finding.is_verified_citation,
                }
                for finding in verified_findings
            ]
            await self._session.execute(insert_sql, rows)

        await self._session.execute(
            text(
                """
                UPDATE audit_jobs
                SET status = 'COMPLETED',
                    overall_risk_score = :overall_risk_score,
                    summary = :summary,
                    completed_at = NOW(),
                    error_message = NULL,
                    updated_at = NOW()
                WHERE id = CAST(:audit_job_id AS uuid)
                  AND tenant_id = CAST(:tenant_id AS uuid)
                """
            ),
            {
                "overall_risk_score": overall_risk_score,
                "summary": summary,
                "audit_job_id": audit_job_id_str,
                "tenant_id": tenant_id_str,
            },
        )
        await self._session.commit()

        await self._publisher.publish(
            tenant_id=tenant_id_str,
            audit_job_id=audit_job_id_str,
            stage="COMPLETED",
            progress_pct=100,
            message=summary,
        )

        return RunAuditResponse(
            audit_job_id=request.audit_job_id,
            status="COMPLETED",
            overall_risk_score=overall_risk_score,
            findings_count=len(verified_findings),
        )
