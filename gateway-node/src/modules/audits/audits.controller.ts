import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/AppError.js';
import type {
  AuditIdParams,
  CreateAuditInput,
  ListAuditsQuery,
} from './audits.schema.js';
import * as auditsService from './audits.service.js';

/**
 * Handles `POST /api/v1/audits`.
 */
export async function createAudit(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const { contractId } = req.body as CreateAuditInput;
    const rawHeader = req.headers['idempotency-key'];
    const idempotencyKey = Array.isArray(rawHeader)
      ? rawHeader[0]
      : rawHeader;

    const result = await auditsService.createAudit(
      req.user.tenantId,
      req.user.userId,
      contractId,
      idempotencyKey
    );

    res.status(result.created ? 202 : 200).json({
      success: true,
      data: result.auditJob,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `GET /api/v1/audits`.
 */
export async function listAudits(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const query = req.query as unknown as ListAuditsQuery;
    const result = await auditsService.listAudits(req.user.tenantId, query);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `GET /api/v1/audits/:id`.
 */
export async function getAuditById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const { id } = req.params as AuditIdParams;
    const result = await auditsService.getAuditById(req.user.tenantId, id);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err: unknown) {
    next(err);
  }
}
