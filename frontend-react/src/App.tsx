import { useCallback, useEffect, useState, type ReactNode } from 'react';
import {
  FileCheck2,
  FileText,
  LogOut,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { AuditProgressTracker } from './components/AuditProgressTracker.tsx';
import { AuditReportView } from './components/AuditReportView.tsx';
import { AuthPage } from './components/AuthPage.tsx';
import { DocumentUploadModal } from './components/DocumentUploadModal.tsx';
import { useAuth } from './context/AuthContext.tsx';
import { ApiClientError, apiRequest } from './lib/apiClient.ts';
import type {
  AuditJob,
  ContractDocument,
  PaginatedResult,
  PolicyDocument,
} from './types/api.ts';

type WorkspaceTab = 'policies' | 'contracts' | 'audits';

export function App(): ReactNode {
  const { token, user, tenant, isLoading, logout } = useAuth();
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('policies');
  const [policies, setPolicies] = useState<Array<PolicyDocument>>([]);
  const [contracts, setContracts] = useState<Array<ContractDocument>>([]);
  const [audits, setAudits] = useState<Array<AuditJob>>([]);
  const [selectedAudit, setSelectedAudit] = useState<AuditJob | null>(null);
  const [uploadModalKind, setUploadModalKind] = useState<
    'policy' | 'contract' | null
  >(null);
  const [bannerError, setBannerError] = useState<string | null>(null);

  const loadWorkspaceData = useCallback(async (): Promise<void> => {
    if (!token) {
      return;
    }
    try {
      setBannerError(null);
      const [policyRes, contractRes, auditRes] = await Promise.all([
        apiRequest<PaginatedResult<PolicyDocument>>('/policies?limit=50'),
        apiRequest<PaginatedResult<ContractDocument>>('/contracts?limit=50'),
        apiRequest<PaginatedResult<AuditJob>>('/audits?limit=50'),
      ]);
      setPolicies(policyRes.items);
      setContracts(contractRes.items);
      setAudits(auditRes.items);
    } catch (err: unknown) {
      setBannerError(
        err instanceof ApiClientError ? err.message : 'Failed to load workspace'
      );
    }
  }, [token]);

  useEffect(() => {
    void loadWorkspaceData();
  }, [loadWorkspaceData]);

  const handleDeletePolicy = async (policyId: string): Promise<void> => {
    try {
      setBannerError(null);
      await apiRequest<{ deleted: boolean }>(`/policies/${policyId}`, {
        method: 'DELETE',
      });
      await loadWorkspaceData();
    } catch (err: unknown) {
      setBannerError(
        err instanceof ApiClientError ? err.message : 'Failed to delete policy'
      );
    }
  };

  const handleRunAudit = async (contractId: string): Promise<void> => {
    if (!tenant) {
      return;
    }
    try {
      setBannerError(null);
      const idempotencyKey = `ui-${tenant.id}-${contractId}`;
      const job = await apiRequest<AuditJob>('/audits', {
        method: 'POST',
        headers: {
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({ contractId }),
      });
      await loadWorkspaceData();
      setSelectedAudit(job);
      setActiveTab('audits');
    } catch (err: unknown) {
      setBannerError(
        err instanceof ApiClientError ? err.message : 'Failed to start audit'
      );
    }
  };

  const handleSelectAudit = async (auditId: string): Promise<void> => {
    try {
      setBannerError(null);
      const fullJob = await apiRequest<AuditJob>(`/audits/${auditId}`);
      setSelectedAudit(fullJob);
    } catch (err: unknown) {
      setBannerError(
        err instanceof ApiClientError ? err.message : 'Failed to load audit'
      );
    }
  };

  const handleAuditTerminal = useCallback(
    async (auditId: string): Promise<void> => {
      await loadWorkspaceData();
      try {
        const fullJob = await apiRequest<AuditJob>(`/audits/${auditId}`);
        setSelectedAudit(fullJob);
      } catch {
        // Ignore transient fetch errors
      }
    },
    [loadWorkspaceData]
  );

  if (isLoading) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-600">
        Loading workspace...
      </div>
    );
  }

  if (!token || !user || !tenant) {
    return <AuthPage />;
  }

  const canWrite = user.role === 'ADMIN' || user.role === 'AUDITOR';
  const isAdmin = user.role === 'ADMIN';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className="p-2 rounded-lg bg-indigo-600 text-white">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <div className="font-bold text-slate-900">ClauseGuard</div>
              <div className="text-xs text-slate-500">
                {tenant.name} (<span className="font-mono">{tenant.slug}</span>)
              </div>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <span className="px-2.5 py-1 rounded-full bg-indigo-50 text-indigo-700 text-xs font-semibold">
              {user.role}
            </span>
            <span className="text-sm text-slate-700 hidden sm:inline">
              {user.fullName}
            </span>
            <button
              type="button"
              onClick={logout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              <LogOut className="w-3.5 h-3.5" />
              Sign Out
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 py-6 space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex gap-2">
            {(
              [
                { id: 'policies', label: 'Policies Playbook', icon: FileText },
                { id: 'contracts', label: 'Vendor Contracts', icon: FileCheck2 },
                { id: 'audits', label: 'Audit Reports', icon: ShieldCheck },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition ${
                    activeTab === tab.id
                      ? 'bg-indigo-600 text-white shadow-sm'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => void loadWorkspaceData()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-white border border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-100"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
        </div>

        {bannerError && (
          <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-sm text-rose-700">
            {bannerError}
          </div>
        )}

        {activeTab === 'policies' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">
                Company Policies Playbook
              </h2>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => setUploadModalKind('policy')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg"
                >
                  <Plus className="w-4 h-4" />
                  Upload Policy
                </button>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
              {policies.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No policies uploaded yet.
                </div>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Title</th>
                      <th className="px-4 py-3">File</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3">Chunks</th>
                      <th className="px-4 py-3 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {policies.map((policy) => (
                      <tr key={policy.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {policy.title}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {policy.fileName}
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 text-xs font-semibold">
                            {policy.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {policy.chunkCount}
                        </td>
                        <td className="px-4 py-3 text-right">
                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => void handleDeletePolicy(policy.id)}
                              className="inline-flex items-center gap-1 text-xs text-rose-600 hover:text-rose-800"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Delete
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}

        {activeTab === 'contracts' && (
          <section className="space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-semibold text-slate-900">
                Vendor Contracts
              </h2>
              {canWrite && (
                <button
                  type="button"
                  onClick={() => setUploadModalKind('contract')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium rounded-lg"
                >
                  <Plus className="w-4 h-4" />
                  Upload Contract
                </button>
              )}
            </div>

            <div className="bg-white rounded-xl border border-slate-200 overflow-hidden shadow-sm">
              {contracts.length === 0 ? (
                <div className="p-8 text-center text-sm text-slate-500">
                  No vendor contracts uploaded yet.
                </div>
              ) : (
                <table className="w-full text-left text-sm">
                  <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                    <tr>
                      <th className="px-4 py-3">Title</th>
                      <th className="px-4 py-3">Counterparty</th>
                      <th className="px-4 py-3">Status</th>
                      <th className="px-4 py-3 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {contracts.map((contract) => (
                      <tr key={contract.id}>
                        <td className="px-4 py-3 font-medium text-slate-900">
                          {contract.title}
                        </td>
                        <td className="px-4 py-3 text-slate-600">
                          {contract.counterpartyName ?? '—'}
                        </td>
                        <td className="px-4 py-3">
                          <span className="px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 text-xs font-semibold">
                            {contract.status}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right">
                          {canWrite && contract.status === 'UPLOADED' && (
                            <button
                              type="button"
                              onClick={() => void handleRunAudit(contract.id)}
                              className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-medium rounded-lg"
                            >
                              <Play className="w-3.5 h-3.5" />
                              Run Compliance Audit
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          </section>
        )}

        {activeTab === 'audits' && (
          <section className="grid lg:grid-cols-3 gap-6">
            <div className="bg-white rounded-xl border border-slate-200 p-4 shadow-sm space-y-2 h-fit">
              <h2 className="text-sm font-semibold text-slate-900 mb-3">
                Audit Jobs
              </h2>
              {audits.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No audit jobs triggered yet.
                </p>
              ) : (
                audits.map((job) => (
                  <button
                    key={job.id}
                    type="button"
                    onClick={() => void handleSelectAudit(job.id)}
                    className={`w-full text-left p-3 rounded-lg border transition ${
                      selectedAudit?.id === job.id
                        ? 'border-indigo-500 bg-indigo-50/50'
                        : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <span className="text-sm font-medium text-slate-900 truncate">
                        {job.contract?.title ?? job.contractId}
                      </span>
                      <span className="text-[11px] font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-700">
                        {job.status}
                      </span>
                    </div>
                    {job.overallRiskScore !== null && (
                      <div className="text-xs text-slate-500 mt-1">
                        Risk Score: {job.overallRiskScore.toFixed(1)}
                      </div>
                    )}
                  </button>
                ))
              )}
            </div>

            <div className="lg:col-span-2">
              {!selectedAudit ? (
                <div className="bg-white rounded-xl border border-slate-200 p-10 text-center text-sm text-slate-500">
                  Select an audit job to view live progress or compliance findings.
                </div>
              ) : selectedAudit.status === 'QUEUED' ||
                selectedAudit.status === 'PROCESSING' ? (
                <AuditProgressTracker
                  auditId={selectedAudit.id}
                  token={token}
                  onTerminal={() => void handleAuditTerminal(selectedAudit.id)}
                />
              ) : (
                <AuditReportView auditJob={selectedAudit} />
              )}
            </div>
          </section>
        )}
      </main>

      {uploadModalKind && (
        <DocumentUploadModal
          kind={uploadModalKind}
          onClose={() => setUploadModalKind(null)}
          onSuccess={() => {
            setUploadModalKind(null);
            void loadWorkspaceData();
          }}
        />
      )}
    </div>
  );
}
