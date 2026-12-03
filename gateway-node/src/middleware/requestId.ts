import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/**
 * Attaches a correlation requestId to every incoming request and echoes it
 * back in the `X-Request-Id` response header.
 */
export function requestId(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const incomingHeader = req.headers['x-request-id'];
  const existingId = Array.isArray(incomingHeader)
    ? incomingHeader[0]
    : incomingHeader;

  const id =
    typeof existingId === 'string' && existingId.trim().length > 0
      ? existingId.trim()
      : crypto.randomUUID();

  req.requestId = id;
  res.setHeader('X-Request-Id', id);
  next();
}
