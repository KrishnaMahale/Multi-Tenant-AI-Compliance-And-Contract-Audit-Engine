import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { AppError } from '../shared/errors/AppError.js';
import type { AuthenticatedUserRole } from '../shared/types/express.js';

/**
 * Role-Based Access Control (RBAC) guard middleware.
 * Restricts route access to users whose `req.user.role` is in `allowedRoles`.
 */
export function authorize(
  ...allowedRoles: Array<AuthenticatedUserRole>
): RequestHandler {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (!req.user || !allowedRoles.includes(req.user.role)) {
      next(AppError.forbidden('Insufficient permissions for this action'));
      return;
    }

    next();
  };
}
