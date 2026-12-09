import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import type { AuditFinding, AuditJob, FindingStatus } from '../types/api.ts';

interface AuditReportViewProps {
  auditJob: AuditJob;
}

const STATUS_BADGE: Record<FindingStatus, string> = {
  PASS: 'bg-emerald-100 text-emerald-800',
  FLAGGED: 'bg-amber-100 text-amber-800',
  MISSING: 'bg-rose-100 text-rose-800',
};

const SEVERITY_BADGE: Record<AuditFinding['severity'], string> = {
  LOW: 'bg-slate-100 text-slate-700',
  MEDIUM: 'bg-amber-100 text-amber-800',
  HIGH: 'bg-orange-100 text-orange-800',
  CRITICAL: 'bg-rose-100 text-rose-800',
};

export function AuditReportView({ auditJob }: AuditReportViewProps): ReactNode {
  const [statusFilter, setStatusFilter] = useState<'ALL' | FindingStatus>('ALL');
  const findings = auditJob.auditFindings ?? [];

  const filtered = useMemo(() => {
    if (statusFilter === 'ALL') {
      return findings;
    }
    return findings.filter((f) => f.status === statusFilter);
  }, [findings, statusFilter]);

  const riskScore = auditJob.overallRiskScore ?? 0;
  const riskColor =
    riskScore >= 60
      ? 'text-rose-600 bg-rose-50 border-rose-200'
      : riskScore >= 30
        ? 'text-amber-600 bg-amber-50 border-amber-200'
        : 'text-emerald-600 bg-emerald-50 border-emerald-200';

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-5 h-5 text-indigo-600" />
            <h3 className="text-lg font-semibold text-slate-900">
              Compliance Audit Report
            </h3>
          </div>
          <p className="text-sm text-slate-600">
            {auditJob.summary ?? 'Audit completed.'}
          </p>
        </div>

        <div
          className={`px-5 py-3 rounded-xl border text-center shrink-0 ${riskColor}`}
        >
          <div className="text-xs font-medium uppercase tracking-wide">
            Risk Score
          </div>
          <div className="text-2xl font-bold">{riskScore.toFixed(1)} / 100</div>
        </div>
      </div>

      <div className="flex items-center gap-2">
        {(['ALL', 'FLAGGED', 'MISSING', 'PASS'] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setStatusFilter(tab)}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium transition ${
              statusFilter === tab
                ? 'bg-indigo-600 text-white'
                : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
          >
            {tab}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-slate-500">
          No findings match the selected filter.
        </div>
      ) : (
        <div className="space-y-4">
          {filtered.map((finding) => (
            <div
              key={finding.id}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-sm space-y-3"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-md bg-slate-100 text-slate-800 text-xs font-semibold">
                    {finding.clauseCategory}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-xs font-semibold ${STATUS_BADGE[finding.status]}`}
                  >
                    {finding.status}
                  </span>
                  <span
                    className={`px-2.5 py-0.5 rounded-md text-xs font-semibold ${SEVERITY_BADGE[finding.severity]}`}
                  >
                    {finding.severity}
                  </span>
                </div>

                {finding.isVerifiedCitation ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs font-medium">
                    <ShieldCheck className="w-3.5 h-3.5" />
                    Verified DB Citation
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-slate-100 text-slate-500 text-xs font-medium">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    No Direct Citation
                  </span>
                )}
              </div>

              <div className="grid md:grid-cols-2 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="font-semibold text-slate-700 mb-1">
                    Contract Clause Quote
                  </div>
                  <p className="text-slate-600 whitespace-pre-wrap">
                    {finding.contractQuote}
                  </p>
                </div>

                <div className="p-3 rounded-lg bg-indigo-50/50 border border-indigo-100">
                  <div className="font-semibold text-indigo-900 mb-1">
                    Authoritative Policy Quote
                  </div>
                  <p className="text-indigo-800 whitespace-pre-wrap">
                    {finding.policyQuote ?? 'No matching policy chunk cited.'}
                  </p>
                </div>
              </div>

              <div className="text-sm text-slate-700">
                <span className="font-semibold">Reasoning: </span>
                {finding.reasoning}
              </div>

              {finding.recommendation && (
                <div className="flex items-start gap-2 p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs text-amber-900">
                  <CheckCircle2 className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <span className="font-semibold">Recommendation: </span>
                    {finding.recommendation}
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
