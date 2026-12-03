import type { NextFunction, Request, Response } from 'express';
import jwt, { type JwtPayload } from 'jsonwebtoken';
import { env } from '../config/env.js';
import { AppError } from '../shared/errors/AppError.js';
import type { AuthenticatedUserRole } from '../shared/types/express.js';

const VALID_ROLES = new Set<AuthenticatedUserRole>([
  'ADMIN',
  'AUDITOR',
  'VIEWER',
]);

function isValidRole(value: unknown): value is AuthenticatedUserRole {
  return (
    typeof value === 'string' &&
    VALID_ROLES.has(value as AuthenticatedUserRole)
  );
}

/**
 * Verifies the Bearer JWT from the Authorization header and attaches
 * `{ userId, tenantId, role }` to `req.user`.
 */
export function authenticate(
  req: Request,
  _res: Response,
  next: NextFunction
): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    next(AppError.unauthorized('Missing or invalid authorization token'));
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (token.length === 0) {
    next(AppError.unauthorized('Missing or invalid authorization token'));
    return;
  }

  try {
    const decoded = jwt.verify(token, env.JWT_SECRET);
    if (typeof decoded === 'string') {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const payload: JwtPayload = decoded;
    const userId = payload.sub;
    const tenantId: unknown = payload['tenantId'];
    const role: unknown = payload['role'];

    if (
      typeof userId !== 'string' ||
      userId.length === 0 ||
      typeof tenantId !== 'string' ||
      tenantId.length === 0 ||
      !isValidRole(role)
    ) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    req.user = {
      userId,
      tenantId,
      role,
    };
    next();
  } catch (err: unknown) {
    if (err instanceof jwt.TokenExpiredError) {
      next(AppError.unauthorized('Authorization token has expired'));
      return;
    }
    if (err instanceof jwt.JsonWebTokenError) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }
    next(err);
  }
}
