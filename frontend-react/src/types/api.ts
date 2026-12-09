export type UserRole = 'ADMIN' | 'AUDITOR' | 'VIEWER';

export type DocumentStatus =
  | 'PENDING_UPLOAD'
  | 'UPLOADED'
  | 'PROCESSING'
  | 'INDEXED'
  | 'FAILED';

export type AuditStatus = 'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'FAILED';

export type FindingStatus = 'PASS' | 'FLAGGED' | 'MISSING';

export type FindingSeverity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface ApiErrorDetail {
  path?: string;
  message: string;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: Array<ApiErrorDetail> | unknown;
}

export interface ApiResponse<T> {
  success: boolean;
  data?: T;
  error?: ApiErrorPayload;
  requestId?: string;
}

export interface UserProfile {
  id: string;
  tenantId: string;
  email: string;
  fullName: string;
  role: UserRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface TenantInfo {
  id: string;
  name: string;
  slug: string;
  planTier: string;
  createdAt: string;
  updatedAt: string;
}

export interface AuthPayload {
  token: string;
  user: UserProfile;
  tenant: TenantInfo;
}

export interface PresignedUploadResult {
  uploadUrl: string;
  storageKey: string;
  expiresInSeconds: number;
  method: 'PUT';
  requiredHeaders: Record<string, string>;
}

export interface PolicyDocument {
  id: string;
  tenantId: string;
  uploadedById: string;
  title: string;
  fileName: string;
  storageKey: string;
  mimeType: string;
  fileSizeBytes: number;
  status: DocumentStatus;
  chunkCount: number;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ContractDocument {
  id: string;
  tenantId: string;
  uploadedById: string;
  title: string;
  counterpartyName: string | null;
  fileName: string;
  storageKey: string;
  mimeType: string;
  fileSizeBytes: number;
  status: DocumentStatus;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AuditFinding {
  id: string;
  tenantId: string;
  auditJobId: string;
  clauseCategory: string;
  status: FindingStatus;
  severity: FindingSeverity;
  contractQuote: string;
  policyChunkId: string | null;
  policyQuote: string | null;
  reasoning: string;
  recommendation: string | null;
  isVerifiedCitation: boolean;
  createdAt: string;
}

export interface AuditJob {
  id: string;
  tenantId: string;
  contractId: string;
  triggeredById: string;
  status: AuditStatus;
  idempotencyKey: string;
  overallRiskScore: number | null;
  summary: string | null;
  startedAt: string | null;
  completedAt: string | null;
  errorMessage: string | null;
  createdAt: string;
  updatedAt: string;
  contract?: {
    id: string;
    title: string;
  };
  auditFindings?: Array<AuditFinding>;
}

export interface AuditProgressEvent {
  audit_job_id: string;
  stage: string;
  progress_pct: number;
  message: string;
  timestamp: string;
}

export interface PaginatedResult<T> {
  items: Array<T>;
  pagination: {
    page: number;
    limit: number;
    total: number;
  };
}
