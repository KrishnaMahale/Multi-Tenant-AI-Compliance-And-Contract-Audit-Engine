import { useState, type FormEvent, type ReactNode } from 'react';
import { CheckCircle2, FileUp, Loader2, X } from 'lucide-react';
import {
  ApiClientError,
  apiRequest,
  uploadFileToPresignedUrl,
} from '../lib/apiClient.ts';
import type {
  ContractDocument,
  PolicyDocument,
  PresignedUploadResult,
} from '../types/api.ts';

type UploadKind = 'policy' | 'contract';
type UploadPhase = 'idle' | 'requesting' | 'uploading' | 'confirming' | 'done';

interface DocumentUploadModalProps {
  kind: UploadKind;
  onClose: () => void;
  onSuccess: () => void;
}

const ALLOWED_EXTENSIONS = '.pdf,.docx';

export function DocumentUploadModal({
  kind,
  onClose,
  onSuccess,
}: DocumentUploadModalProps): ReactNode {
  const [title, setTitle] = useState('');
  const [counterpartyName, setCounterpartyName] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [phase, setPhase] = useState<UploadPhase>('idle');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent): Promise<void> => {
    e.preventDefault();
    if (!file) {
      setError('Please select a PDF or DOCX file.');
      return;
    }

    setError(null);
    const mimeType =
      file.type ||
      (file.name.toLowerCase().endsWith('.docx')
        ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
        : 'application/pdf');

    try {
      setPhase('requesting');
      if (kind === 'policy') {
        const init = await apiRequest<{
          policy: PolicyDocument;
          upload: PresignedUploadResult;
        }>('/policies/upload-url', {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            fileName: file.name,
            mimeType,
            fileSizeBytes: file.size,
          }),
        });

        setPhase('uploading');
        await uploadFileToPresignedUrl(init.upload, file);

        setPhase('confirming');
        await apiRequest<PolicyDocument>(`/policies/${init.policy.id}/confirm`, {
          method: 'POST',
        });
      } else {
        const init = await apiRequest<{
          contract: ContractDocument;
          upload: PresignedUploadResult;
        }>('/contracts/upload-url', {
          method: 'POST',
          body: JSON.stringify({
            title: title.trim(),
            ...(counterpartyName.trim()
              ? { counterpartyName: counterpartyName.trim() }
              : {}),
            fileName: file.name,
            mimeType,
            fileSizeBytes: file.size,
          }),
        });

        setPhase('uploading');
        await uploadFileToPresignedUrl(init.upload, file);

        setPhase('confirming');
        await apiRequest<ContractDocument>(
          `/contracts/${init.contract.id}/confirm`,
          { method: 'POST' }
        );
      }

      setPhase('done');
      onSuccess();
    } catch (err: unknown) {
      setPhase('idle');
      if (err instanceof ApiClientError) {
        setError(err.message);
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Upload failed');
      }
    }
  };

  const steps: Array<{ key: UploadPhase; label: string }> = [
    { key: 'requesting', label: '1. Requesting Signed URL' },
    { key: 'uploading', label: '2. Uploading Binary' },
    { key: 'confirming', label: '3. Confirming Storage' },
  ];

  const phaseOrder: Record<UploadPhase, number> = {
    idle: 0,
    requesting: 1,
    uploading: 2,
    confirming: 3,
    done: 4,
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 px-4">
      <div className="w-full max-w-md bg-white rounded-2xl shadow-xl border border-slate-200 p-6">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-slate-900">
            {kind === 'policy'
              ? 'Upload Company Policy'
              : 'Upload Vendor Contract'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-slate-600"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
            {error}
          </div>
        )}

        <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Document Title
            </label>
            <input
              type="text"
              required
              minLength={2}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                kind === 'policy'
                  ? 'Information Security Policy v2'
                  : 'Acme Corp MSA 2026'
              }
              className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          {kind === 'contract' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Counterparty Name (optional)
              </label>
              <input
                type="text"
                value={counterpartyName}
                onChange={(e) => setCounterpartyName(e.target.value)}
                placeholder="Acme Corp"
                className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
              />
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              PDF or DOCX File (max 25 MB)
            </label>
            <input
              type="file"
              accept={ALLOWED_EXTENSIONS}
              required
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
              className="w-full text-sm text-slate-600 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:bg-indigo-50 file:text-indigo-700 file:font-medium hover:file:bg-indigo-100"
            />
          </div>

          {phase !== 'idle' && (
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2">
              {steps.map((step) => {
                const currentRank = phaseOrder[phase];
                const stepRank = phaseOrder[step.key];
                const isComplete = currentRank > stepRank;
                const isActive = currentRank === stepRank;
                return (
                  <div
                    key={step.key}
                    className="flex items-center gap-2 text-xs text-slate-700"
                  >
                    {isComplete ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                    ) : isActive ? (
                      <Loader2 className="w-4 h-4 text-indigo-600 animate-spin" />
                    ) : (
                      <div className="w-4 h-4 rounded-full border border-slate-300" />
                    )}
                    <span className={isActive ? 'font-semibold' : ''}>
                      {step.label}
                    </span>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={phase !== 'idle'}
              className="inline-flex items-center gap-2 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-medium rounded-lg"
            >
              <FileUp className="w-4 h-4" />
              {phase === 'idle' ? 'Upload & Confirm' : 'Uploading...'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
