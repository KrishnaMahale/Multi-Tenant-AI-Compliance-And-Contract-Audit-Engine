import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/AppError.js';
import type {
  InviteUserInput,
  UpdateUserRoleInput,
  UpdateUserRoleParams,
} from './tenants.schema.js';
import * as tenantsService from './tenants.service.js';

/**
 * Handles `POST /api/v1/tenants/users`.
 */
export async function inviteUser(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const input = req.body as InviteUserInput;
    const user = await tenantsService.inviteUser(req.user.tenantId, input);
    res.status(201).json({
      success: true,
      data: user,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `GET /api/v1/tenants/users`.
 */
export async function listUsers(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const users = await tenantsService.listUsers(req.user.tenantId);
    res.status(200).json({
      success: true,
      data: users,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `PATCH /api/v1/tenants/users/:userId/role`.
 */
export async function updateUserRole(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const { userId } = req.params as UpdateUserRoleParams;
    const input = req.body as UpdateUserRoleInput;
    const user = await tenantsService.updateUserRole(
      req.user.tenantId,
      userId,
      input
    );
    res.status(200).json({
      success: true,
      data: user,
    });
  } catch (err: unknown) {
    next(err);
  }
}
