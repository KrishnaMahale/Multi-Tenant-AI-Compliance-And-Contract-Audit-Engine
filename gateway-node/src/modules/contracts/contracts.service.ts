import crypto from 'node:crypto';
import path from 'node:path';
import type { Contract } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { storageProvider } from '../../shared/adapters/storage.factory.js';
import { AppError } from '../../shared/errors/AppError.js';
import type { PresignedUploadResult } from '../../shared/interfaces/storage.port.js';
import type {
  InitiateContractUploadInput,
  ListContractsQuery,
} from './contracts.schema.js';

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

export interface InitiateContractUploadResult {
  contract: Contract;
  upload: PresignedUploadResult;
}

export interface PaginatedContractsResult {
  items: Array<Contract>;
  pagination: {
    page: number;
    limit: number;
    total: number;
  };
}

export interface ContractDetailResult {
  contract: Contract;
  downloadUrl: string;
}

/**
 * Initiates a two-phase contract upload: creates a `PENDING_UPLOAD` record and
 * returns a presigned/signed upload URL.
 */
export async function initiateUpload(
  tenantId: string,
  userId: string,
  input: InitiateContractUploadInput
): Promise<InitiateContractUploadResult> {
  const documentId = crypto.randomUUID();
  const safeFileName = sanitizeFileName(input.fileName);
  const storageKey = `tenants/${tenantId}/contracts/${documentId}/${safeFileName}`;

  const contract = await prisma.contract.create({
    data: {
      id: documentId,
      tenantId,
      uploadedById: userId,
      title: input.title,
      ...(input.counterpartyName !== undefined
        ? { counterpartyName: input.counterpartyName }
        : {}),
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

  return { contract, upload };
}

/**
 * Confirms that a contract file exists in storage and transitions its status to `UPLOADED`.
 */
export async function confirmUpload(
  tenantId: string,
  contractId: string
): Promise<Contract> {
  const contract = await prisma.contract.findFirst({
    where: { id: contractId, tenantId },
  });

  if (!contract) {
    throw AppError.notFound('Contract not found');
  }

  if (contract.status !== 'PENDING_UPLOAD') {
    throw AppError.conflict(
      'Contract upload has already been confirmed or processed'
    );
  }

  const metadata = await storageProvider.headObject(contract.storageKey);
  if (!metadata.exists) {
    throw AppError.badRequest('File not found in storage');
  }

  return prisma.contract.update({
    where: { id: contract.id },
    data: { status: 'UPLOADED' },
  });
}

/**
 * Returns a paginated list of contracts scoped to `tenantId`.
 */
export async function listContracts(
  tenantId: string,
  query: ListContractsQuery
): Promise<PaginatedContractsResult> {
  const where = {
    tenantId,
    ...(query.status ? { status: query.status } : {}),
  };

  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    prisma.contract.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
    }),
    prisma.contract.count({ where }),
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
 * Fetches a single contract scoped to `tenantId` along with a signed download URL.
 */
export async function getContractById(
  tenantId: string,
  contractId: string
): Promise<ContractDetailResult> {
  const contract = await prisma.contract.findFirst({
    where: { id: contractId, tenantId },
  });

  if (!contract) {
    throw AppError.notFound('Contract not found');
  }

  const downloadUrl = await storageProvider.generateDownloadUrl({
    storageKey: contract.storageKey,
  });

  return { contract, downloadUrl };
}

/**
 * Deletes a contract scoped to `tenantId` and removes its object from storage.
 */
export async function deleteContract(
  tenantId: string,
  contractId: string
): Promise<void> {
  const contract = await prisma.contract.findFirst({
    where: { id: contractId, tenantId },
  });

  if (!contract) {
    throw AppError.notFound('Contract not found');
  }

  await prisma.contract.deleteMany({
    where: { id: contract.id, tenantId },
  });

  await storageProvider.deleteObject(contract.storageKey);
}
