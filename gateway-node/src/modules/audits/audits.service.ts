import crypto from 'node:crypto';
import type { AuditFinding, AuditJob } from '@prisma/client';
import { prisma } from '../../config/prisma.js';
import { jobQueue } from '../../shared/adapters/queue.factory.js';
import { AppError } from '../../shared/errors/AppError.js';
import type { ListAuditsQuery } from './audits.schema.js';

export interface CreateAuditResult {
  auditJob: AuditJob;
  created: boolean;
}

export interface AuditJobWithContract extends AuditJob {
  contract: {
    id: string;
    title: string;
  };
}

export interface PaginatedAuditsResult {
  items: Array<AuditJobWithContract>;
  pagination: {
    page: number;
    limit: number;
    total: number;
  };
}

export interface AuditDetailResult extends AuditJob {
  auditFindings: Array<AuditFinding>;
}

/**
 * Idempotently creates or re-queues an AuditJob for a confirmed contract and
 * enqueues a CONTRACT_AUDIT job onto the configured QueueProvider.
 */
export async function createAudit(
  tenantId: string,
  userId: string,
  contractId: string,
  idempotencyKeyHeader?: string
): Promise<CreateAuditResult> {
  const idempotencyKey =
    idempotencyKeyHeader && idempotencyKeyHeader.trim().length > 0
      ? idempotencyKeyHeader.trim()
      : crypto
          .createHash('sha256')
          .update(`${tenantId}:${contractId}`)
          .digest('hex');

  const contract = await prisma.contract.findFirst({
    where: { id: contractId, tenantId },
  });

  if (!contract) {
    throw AppError.notFound('Contract not found');
  }

  if (contract.status !== 'UPLOADED') {
    throw AppError.badRequest(
      'Contract must be in UPLOADED status before auditing',
      'CONTRACT_NOT_READY'
    );
  }

  const indexedPolicy = await prisma.policyDocument.findFirst({
    where: { tenantId, status: 'INDEXED' },
    select: { id: true },
  });

  if (!indexedPolicy) {
    throw AppError.badRequest(
      'At least one indexed policy document is required before running an audit',
      'NO_INDEXED_POLICIES'
    );
  }

  const existing = await prisma.auditJob.findFirst({
    where: { tenantId, idempotencyKey },
  });

  if (existing && existing.status !== 'FAILED') {
    return { auditJob: existing, created: false };
  }

  const auditJob = existing
    ? await prisma.auditJob.update({
        where: { id: existing.id },
        data: {
          triggeredById: userId,
          status: 'QUEUED',
          overallRiskScore: null,
          summary: null,
          startedAt: null,
          completedAt: null,
          errorMessage: null,
        },
      })
    : await prisma.auditJob.create({
        data: {
          tenantId,
          contractId: contract.id,
          triggeredById: userId,
          status: 'QUEUED',
          idempotencyKey,
        },
      });

  await jobQueue.enqueue({
    type: 'CONTRACT_AUDIT',
    tenantId,
    auditJobId: auditJob.id,
    contractId: contract.id,
    storageKey: contract.storageKey,
    enqueuedAt: new Date().toISOString(),
  });

  return { auditJob, created: true };
}

/**
 * Returns a paginated list of AuditJobs scoped to `tenantId`.
 */
export async function listAudits(
  tenantId: string,
  query: ListAuditsQuery
): Promise<PaginatedAuditsResult> {
  const where = {
    tenantId,
    ...(query.status ? { status: query.status } : {}),
  };

  const skip = (query.page - 1) * query.limit;

  const [items, total] = await Promise.all([
    prisma.auditJob.findMany({
      where,
      skip,
      take: query.limit,
      orderBy: { createdAt: 'desc' },
      include: {
        contract: {
          select: {
            id: true,
            title: true,
          },
        },
      },
    }),
    prisma.auditJob.count({ where }),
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
 * Fetches a single AuditJob and its ordered AuditFindings scoped to `tenantId`.
 */
export async function getAuditById(
  tenantId: string,
  auditJobId: string
): Promise<AuditDetailResult> {
  const auditJob = await prisma.auditJob.findFirst({
    where: { id: auditJobId, tenantId },
    include: {
      auditFindings: {
        orderBy: { createdAt: 'asc' },
      },
    },
  });

  if (!auditJob) {
    throw AppError.notFound('Audit job not found');
  }

  return auditJob;
}
