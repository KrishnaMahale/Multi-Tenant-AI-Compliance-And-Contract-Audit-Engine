import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/AppError.js';
import type {
  ContractIdParams,
  InitiateContractUploadInput,
  ListContractsQuery,
} from './contracts.schema.js';
import * as contractsService from './contracts.service.js';

/**
 * Handles `POST /api/v1/contracts/upload-url`.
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

    const input = req.body as InitiateContractUploadInput;
    const result = await contractsService.initiateUpload(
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
 * Handles `POST /api/v1/contracts/:id/confirm`.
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

    const { id } = req.params as ContractIdParams;
    const contract = await contractsService.confirmUpload(
      req.user.tenantId,
      id
    );

    res.status(200).json({
      success: true,
      data: contract,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `GET /api/v1/contracts`.
 */
export async function listContracts(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const query = req.query as unknown as ListContractsQuery;
    const result = await contractsService.listContracts(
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
 * Handles `GET /api/v1/contracts/:id`.
 */
export async function getContractById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const { id } = req.params as ContractIdParams;
    const result = await contractsService.getContractById(
      req.user.tenantId,
      id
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
 * Handles `DELETE /api/v1/contracts/:id`.
 */
export async function deleteContract(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const { id } = req.params as ContractIdParams;
    await contractsService.deleteContract(req.user.tenantId, id);

    res.status(200).json({
      success: true,
      data: { deleted: true, id },
    });
  } catch (err: unknown) {
    next(err);
  }
}
