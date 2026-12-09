import { useEffect, useState, type ReactNode } from 'react';
import { AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { streamAuditProgress } from '../lib/sseClient.ts';
import type { AuditProgressEvent } from '../types/api.ts';

interface AuditProgressTrackerProps {
  auditId: string;
  token: string;
  onTerminal: (stage: 'COMPLETED' | 'FAILED') => void;
}

const STAGES = [
  'PARSING_CONTRACT',
  'RETRIEVING_POLICIES',
  'AUDITING_CLAUSES',
  'VERIFYING_CITATIONS',
  'COMPLETED',
] as const;

export function AuditProgressTracker({
  auditId,
  token,
  onTerminal,
}: AuditProgressTrackerProps): ReactNode {
  const [event, setEvent] = useState<AuditProgressEvent | null>(null);
  const [streamError, setStreamError] = useState<string | null>(null);

  useEffect(() => {
    setEvent(null);
    setStreamError(null);

    const abort = streamAuditProgress(
      auditId,
      token,
      (incoming) => {
        setEvent(incoming);
        if (incoming.stage === 'COMPLETED' || incoming.stage === 'FAILED') {
          onTerminal(incoming.stage);
        }
      },
      (err) => {
        setStreamError(err.message);
      }
    );

    return abort;
  }, [auditId, token, onTerminal]);

  const pct = event?.progress_pct ?? 5;
  const isFailed = event?.stage === 'FAILED';

  return (
    <div className="bg-white rounded-xl border border-slate-200 p-6 shadow-sm space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-base font-semibold text-slate-900">
            Live Compliance Audit Progress
          </h3>
          <p className="text-xs text-slate-500 mt-0.5">
            Job ID: <span className="font-mono">{auditId}</span>
          </p>
        </div>
        <span
          className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
            isFailed
              ? 'bg-rose-100 text-rose-800'
              : 'bg-indigo-100 text-indigo-800'
          }`}
        >
          {isFailed ? (
            <AlertCircle className="w-3.5 h-3.5" />
          ) : (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          )}
          {event?.stage ?? 'CONNECTING'} ({pct}%)
        </span>
      </div>

      <div className="w-full h-3 bg-slate-100 rounded-full overflow-hidden">
        <div
          className={`h-full transition-all duration-500 ${
            isFailed ? 'bg-rose-500' : 'bg-indigo-600'
          }`}
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>

      <div className="grid grid-cols-5 gap-2">
        {STAGES.map((stage, idx) => {
          const currentIdx = event
            ? STAGES.indexOf(event.stage as (typeof STAGES)[number])
            : -1;
          const done = currentIdx >= idx;
          return (
            <div
              key={stage}
              className={`p-2 rounded-lg border text-center text-[11px] font-medium ${
                done
                  ? 'border-indigo-200 bg-indigo-50 text-indigo-800'
                  : 'border-slate-200 bg-slate-50 text-slate-400'
              }`}
            >
              <div className="flex justify-center mb-1">
                {done ? (
                  <CheckCircle2 className="w-3.5 h-3.5 text-indigo-600" />
                ) : (
                  <div className="w-3.5 h-3.5 rounded-full border border-slate-300" />
                )}
              </div>
              {stage.replace('_', ' ')}
            </div>
          );
        })}
      </div>

      <p className="text-sm text-slate-600">
        {event?.message ?? 'Waiting for worker progress events...'}
      </p>

      {streamError && (
        <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700">
          SSE stream error: {streamError}
        </div>
      )}
    </div>
  );
}
