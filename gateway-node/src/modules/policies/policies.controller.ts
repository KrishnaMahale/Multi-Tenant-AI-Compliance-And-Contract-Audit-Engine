import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/AppError.js';
import type {
  InitiatePolicyUploadInput,
  ListPoliciesQuery,
  PolicyIdParams,
} from './policies.schema.js';
import * as policiesService from './policies.service.js';

/**
 * Handles `POST /api/v1/policies/upload-url`.
 */
export async function initiateUpload(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const input = req.body as InitiatePolicyUploadInput;
    const result = await policiesService.initiateUpload(
      req.user.tenantId,
      req.user.userId,
      input
    );

    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `POST /api/v1/policies/:id/confirm`.
 */
export async function confirmUpload(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const { id } = req.params as PolicyIdParams;
    const policy = await policiesService.confirmUpload(req.user.tenantId, id);

    res.status(200).json({
      success: true,
      data: policy,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `GET /api/v1/policies`.
 */
export async function listPolicies(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const query = req.query as unknown as ListPoliciesQuery;
    const result = await policiesService.listPolicies(
      req.user.tenantId,
      query
    );

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `GET /api/v1/policies/:id`.
 */
export async function getPolicyById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const { id } = req.params as PolicyIdParams;
    const result = await policiesService.getPolicyById(req.user.tenantId, id);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `DELETE /api/v1/policies/:id`.
 */
export async function deletePolicy(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const { id } = req.params as PolicyIdParams;
    await policiesService.deletePolicy(req.user.tenantId, id);

    res.status(200).json({
      success: true,
      data: { deleted: true, id },
    });
  } catch (err: unknown) {
    next(err);
  }
}
