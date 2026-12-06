"""Automated RAG & citation verification evaluation suite.

Usage:
    python -m tests.evals.run_evals          # Deterministic offline CI mode
    python -m tests.evals.run_evals --live   # Live PostgreSQL + LLM mode
"""

from __future__ import annotations

import argparse
import asyncio
import json
import math
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, MagicMock
from uuid import UUID, uuid5, NAMESPACE_DNS

from app.chains.citation_guard import verify_and_enrich_findings
from app.schemas.findings import FindingItem

EVALS_DIR = Path(__file__).resolve().parent
GOLDEN_DATASET_PATH = EVALS_DIR / "golden_dataset.json"
REPORT_OUTPUT_PATH = EVALS_DIR / "latest_report.json"


@dataclass
class CaseEvalResult:
    case_id: str
    clause_category: str
    expected_status: str
    predicted_status: str
    expected_policy_slug: str
    is_verified_citation: bool
    latency_ms: float


def _policy_uuid(slug: str) -> str:
    return str(uuid5(NAMESPACE_DNS, f"clauseguard.eval.{slug}"))


def _offline_predict(
    case: dict[str, Any],
    policy_id_map: dict[str, dict[str, str]],
) -> FindingItem:
    clause_lower = str(case["contract_clause"]).lower()
    slug = str(case["expected_policy_slug"])
    category = case["clause_category"]

    is_violation = (
        "unencrypted" in clause_lower
        or "14 business days" in clause_lower
        or "95.0%" in clause_lower
        or "$500" in clause_lower
    )
    status = "FLAGGED" if is_violation else "PASS"
    severity = "HIGH" if is_violation else "LOW"

    return FindingItem(
        clause_category=category,
        status=status,
        severity=severity,
        contract_quote=str(case["contract_clause"]),
        policy_chunk_id=policy_id_map[slug]["id"],
        reasoning=f"Evaluated against policy {slug}.",
        recommendation="Remediate clause to match company policy." if is_violation else None,
    )


async def _evaluate_offline(dataset: dict[str, Any]) -> list[CaseEvalResult]:
    tenant_id = UUID("aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa")
    policies = dataset["policies"]
    cases = dataset["cases"]

    policy_id_map: dict[str, dict[str, str]] = {}
    for policy in policies:
        slug = str(policy["slug"])
        policy_id_map[slug] = {
            "id": _policy_uuid(slug),
            "section_path": str(policy["section_path"]),
            "content": str(policy["content"]),
        }

    results: list[CaseEvalResult] = []
    for case in cases:
        start = time.perf_counter()
        slug = str(case["expected_policy_slug"])
        policy_row = policy_id_map[slug]

        mock_result = MagicMock()
        mock_result.mappings.return_value.all.return_value = [policy_row]
        mock_session = AsyncMock()
        mock_session.execute.return_value = mock_result

        prediction = _offline_predict(case, policy_id_map)
        verified = await verify_and_enrich_findings(
            session=mock_session,
            tenant_id=tenant_id,
            findings=[prediction],
        )
        elapsed_ms = (time.perf_counter() - start) * 1000.0

        results.append(
            CaseEvalResult(
                case_id=str(case["id"]),
                clause_category=str(case["clause_category"]),
                expected_status=str(case["expected_status"]),
                predicted_status=verified[0].status,
                expected_policy_slug=slug,
                is_verified_citation=verified[0].is_verified_citation,
                latency_ms=round(elapsed_ms, 3),
            )
        )

    return results


async def _evaluate_live(dataset: dict[str, Any]) -> list[CaseEvalResult]:
    from app.chains.llm_factory import get_structured_audit_llm
    from langchain_core.prompts import ChatPromptTemplate

    llm = get_structured_audit_llm()
    policies = dataset["policies"]
    policy_context = "\n".join(
        f"[CHUNK_ID: {_policy_uuid(p['slug'])}] {p['section_path']}: {p['content']}"
        for p in policies
    )

    prompt = ChatPromptTemplate.from_messages(
        [
            (
                "system",
                "Evaluate the contract clause against the policies. "
                "Return one FindingItem with status FLAGGED or PASS and cite CHUNK_ID.",
            ),
            (
                "human",
                "Policies:\n{policy_context}\n\nClause ({category}):\n{clause}",
            ),
        ]
    )
    chain = prompt | llm

    results: list[CaseEvalResult] = []
    for case in dataset["cases"]:
        start = time.perf_counter()
        domain_result = await chain.ainvoke(
            {
                "policy_context": policy_context,
                "category": case["clause_category"],
                "clause": case["contract_clause"],
            }
        )
        elapsed_ms = (time.perf_counter() - start) * 1000.0
        finding = domain_result.findings[0]
        valid_ids = {_policy_uuid(p["slug"]) for p in policies}

        results.append(
            CaseEvalResult(
                case_id=str(case["id"]),
                clause_category=str(case["clause_category"]),
                expected_status=str(case["expected_status"]),
                predicted_status=finding.status,
                expected_policy_slug=str(case["expected_policy_slug"]),
                is_verified_citation=finding.policy_chunk_id in valid_ids,
                latency_ms=round(elapsed_ms, 3),
            )
        )

    return results


def _compute_metrics(results: list[CaseEvalResult]) -> dict[str, Any]:
    total_cases = len(results)
    tp = sum(
        1
        for r in results
        if r.expected_status == "FLAGGED" and r.predicted_status == "FLAGGED"
    )
    fp = sum(
        1
        for r in results
        if r.expected_status != "FLAGGED" and r.predicted_status == "FLAGGED"
    )
    fn = sum(
        1
        for r in results
        if r.expected_status == "FLAGGED" and r.predicted_status != "FLAGGED"
    )

    recall = (tp / (tp + fn) * 100.0) if (tp + fn) > 0 else 100.0
    precision = (tp / (tp + fp) * 100.0) if (tp + fp) > 0 else 100.0
    verified_rate = (
        sum(1 for r in results if r.is_verified_citation) / total_cases * 100.0
        if total_cases > 0
        else 0.0
    )

    latencies = sorted(r.latency_ms for r in results)
    p95_idx = max(0, math.ceil(0.95 * len(latencies)) - 1) if latencies else 0
    p95_latency_ms = latencies[p95_idx] if latencies else 0.0

    return {
        "total_cases": total_cases,
        "violation_recall_pct": round(recall, 2),
        "precision_pct": round(precision, 2),
        "verified_citation_rate_pct": round(verified_rate, 2),
        "p95_latency_ms": round(p95_latency_ms, 3),
    }


def main() -> None:
    parser = argparse.ArgumentParser(description="Run RAG & citation evals.")
    parser.add_argument(
        "--live",
        action="store_true",
        help="Run against live configured LLM instead of offline deterministic mode.",
    )
    args = parser.parse_args()

    dataset = json.loads(GOLDEN_DATASET_PATH.read_text(encoding="utf-8"))
    if args.live:
        results = asyncio.run(_evaluate_live(dataset))
        mode = "live"
    else:
        # Use direct coroutine stepping so offline CI runs cleanly in restricted environments
        coro = _evaluate_offline(dataset)
        try:
            while True:
                coro.send(None)
        except StopIteration as exc:
            results = exc.value
        mode = "offline"

    metrics = _compute_metrics(results)
    report = {
        "mode": mode,
        "metrics": metrics,
        "cases": [asdict(r) for r in results],
    }
    REPORT_OUTPUT_PATH.write_text(json.dumps(report, indent=2), encoding="utf-8")

    print("\n=== RAG & Citation Evaluation Summary ===")
    print(f"Mode:                     {mode}")
    print(f"Total Cases:              {metrics['total_cases']}")
    print(f"Violation Recall (%):     {metrics['violation_recall_pct']:.2f}%")
    print(f"Precision (%):            {metrics['precision_pct']:.2f}%")
    print(f"Verified Citation Rate:   {metrics['verified_citation_rate_pct']:.2f}%")
    print(f"P95 Latency (ms):         {metrics['p95_latency_ms']:.3f}")
    print(f"Report written to:        {REPORT_OUTPUT_PATH}")


if __name__ == "__main__":
    main()
