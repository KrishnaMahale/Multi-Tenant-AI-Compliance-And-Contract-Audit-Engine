import crypto from 'node:crypto';
import path from 'node:path';
import type { PolicyDocument } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { jobQueue } from '../../shared/adapters/queue.factory.js';
import { storageProvider } from '../../shared/adapters/storage.factory.js';
import { AppError } from '../../shared/errors/AppError.js';
import type { PresignedUploadResult } from '../../shared/interfaces/storage.port.js';
import type {
  InitiatePolicyUploadInput,
  ListPoliciesQuery,
} from './policies.schema.js';

function sanitizeFileName(rawName: string): string {
  const baseName = path.basename(rawName.replace(/\\/g, '/'));
  const sanitized = baseName
    .replace(/\.\./g, '')
    .replace(/[^a-zA-Z0-9._-]/g, '_')
    .replace(/^_+/, '');

  if (sanitized.length === 0 || sanitized === '.' || sanitized === '..') {
    throw AppError.badRequest('Invalid file name', 'INVALID_FILE_NAME');
  }

  return sanitized;
}

export interface InitiatePolicyUploadResult {
  policy: PolicyDocument;
  upload: PresignedUploadResult;
}

export interface PaginatedPoliciesResult {
  items: Array<PolicyDocument>;
  pagination: {
    page: number;
    limit: number;
    total: number;
  };
}

export interface PolicyDetailResult {
  policy: PolicyDocument;
  downloadUrl: string;
}

/**
 * Initiates a two-phase policy upload: creates a `PENDING_UPLOAD` record and
 * returns a presigned/signed upload URL.
 */
export async function initiateUpload(
  tenantId: string,
  userId: string,
  input: InitiatePolicyUploadInput
): Promise<InitiatePolicyUploadResult> {
  const documentId = crypto.randomUUID();
  const safeFileName = sanitizeFileName(input.fileName);
  const storageKey = `tenants/${tenantId}/policies/${documentId}/${safeFileName}`;

  const policy = await prisma.policyDocument.create({
    data: {
      id: documentId,
      tenantId,
      uploadedById: userId,
      title: input.title,
      fileName: safeFileName,
      storageKey,
      mimeType: input.mimeType,
      fileSizeBytes: input.fileSizeBytes,
      status: 'PENDING_UPLOAD',
    },
  });

  const upload = await storageProvider.generateUploadUrl({
    storageKey,
    mimeType: input.mimeType,
    fileSizeBytes: input.fileSizeBytes,
  });

  return { policy, upload };
}

/**
 * Confirms that a policy file exists in storage and transitions its status to `UPLOADED`.
 */
export async function confirmUpload(
  tenantId: string,
  policyId: string
): Promise<PolicyDocument> {
  const policy = await prisma.policyDocument.findFirst({
    where: { id: policyId, tenantId },
  });

  if (!policy) {
    throw AppError.notFound('Policy document not found');
  }

  if (policy.status !== 'PENDING_UPLOAD') {
    throw AppError.conflict(
      'Policy upload has already been confirmed or processed'
    );
  }

  const metadata = await storageProvider.headObject(policy.storageKey);
  if (!metadata.exists) {
    throw AppError.badRequest('File not found in storage');
  }

  const updatedPolicy = await prisma.policyDocument.update({
    where: { id: policy.id },
    data: { status: 'UPLOADED' },
  });

  await jobQueue.enqueue({
    type: 'POLICY_INGEST',
    tenantId,
    policyDocumentId: updatedPolicy.id,
    storageKey: updatedPolicy.storageKey,
    enqueuedAt: new Date().toISOString(),
  });

  return updatedPolicy;
}

/**
 * Returns a paginated list of policy documents scoped to `tenantId`.
 */
export async function listPolicies(
  tenantId: string,
  query: ListPoliciesQuery
): Promise<PaginatedPoliciesResult> {
  const where = {
    tenantId,
    ...(query.status ? { status: query.status } : {}),
  };

  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    prisma.policyDocument.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.policyDocument.count({ where }),
  ]);

  return {
    items,
    pagination: {
      page: query.page,
      limit: query.limit,
      total,
    },
  };
}

/**
 * Fetches a single policy document scoped to `tenantId` along with a signed download URL.
 */
export async function getPolicyById(
  tenantId: string,
  policyId: string
): Promise<PolicyDetailResult> {
  const policy = await prisma.policyDocument.findFirst({
    where: { id: policyId, tenantId },
  });

  if (!policy) {
    throw AppError.notFound('Policy document not found');
  }

  const downloadUrl = await storageProvider.generateDownloadUrl({
    storageKey: policy.storageKey,
  });

  return { policy, downloadUrl };
}

/**
 * Deletes a policy document scoped to `tenantId` and removes its object from storage.
 */
export async function deletePolicy(
  tenantId: string,
  policyId: string
): Promise<void> {
  const policy = await prisma.policyDocument.findFirst({
    where: { id: policyId, tenantId },
  });

  if (!policy) {
    throw AppError.notFound('Policy document not found');
  }

  await prisma.policyDocument.deleteMany({
    where: { id: policy.id, tenantId },
  });

  await storageProvider.deleteObject(policy.storageKey);
}
