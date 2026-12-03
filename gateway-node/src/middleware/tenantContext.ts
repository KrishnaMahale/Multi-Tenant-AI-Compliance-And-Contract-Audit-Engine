import type { NextFunction, Request, Response } from 'express';
import { prisma } from '../config/prisma.js';
import { AppError } from '../shared/errors/AppError.js';

/**
 * Verifies that the authenticated user still exists, belongs to `req.user.tenantId`,
 * and is active in PostgreSQL. Must run after `authenticate`.
 */
export async function tenantContext(
  req: Request,
  _res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const user = await prisma.user.findFirst({
      where: {
        id: req.user.userId,
        tenantId: req.user.tenantId,
        isActive: true,
      },
      select: {
        id: true,
      },
    });

    if (!user) {
      next(AppError.forbidden('Tenant access revoked or invalid'));
      return;
    }

    next();
  } catch (err: unknown) {
    next(err);
  }
}
