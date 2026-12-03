import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../../shared/errors/AppError.js';
import type { LoginInput, RegisterTenantInput } from './auth.schema.js';
import * as authService from './auth.service.js';

/**
 * Handles `POST /api/v1/auth/register-tenant`.
 */
export async function registerTenant(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = req.body as RegisterTenantInput;
    const result = await authService.registerTenant(input);
    res.status(201).json({
      success: true,
      data: result,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `POST /api/v1/auth/login`.
 */
export async function login(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    const input = req.body as LoginInput;
    const result = await authService.login(input);
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `GET /api/v1/auth/me`.
 */
export async function getMe(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const result = await authService.getMe(
      req.user.userId,
      req.user.tenantId
    );
    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err: unknown) {
    next(err);
  }
}
