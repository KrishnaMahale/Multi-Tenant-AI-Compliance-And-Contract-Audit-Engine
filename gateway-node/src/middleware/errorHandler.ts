import { Prisma } from '@prisma/client';
import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logger } from '../config/logger.js';
import { AppError } from '../shared/errors/AppError.js';

interface ErrorResponseBody {
  success: false;
  error: {
    code: string;
    message: string;
    details?: unknown;
  };
  requestId: string;
}

function isMalformedJsonError(err: unknown): boolean {
  if (!(err instanceof SyntaxError)) {
    return false;
  }
  const maybeBodyParserErr = err as SyntaxError & {
    status?: number;
    type?: string;
  };
  return (
    maybeBodyParserErr.status === 400 ||
    maybeBodyParserErr.type === 'entity.parse.failed'
  );
}

/**
 * Centralized Express error-handling middleware.
 * Normalizes operational, validation, Prisma, JSON syntax, and unexpected errors
 * into a consistent JSON envelope without leaking internal stack traces.
 */
export function errorHandler(
  err: unknown,
  req: Request,
  res: Response,
  _next: NextFunction
): void {
  const requestId = req.requestId ?? 'unknown';

  if (err instanceof AppError) {
    const body: ErrorResponseBody = {
      success: false,
      error: {
        code: err.code,
        message: err.message,
        ...(err.details !== undefined ? { details: err.details } : {}),
      },
      requestId,
    };
    res.status(err.statusCode).json(body);
    return;
  }

  if (err instanceof ZodError) {
    const body: ErrorResponseBody = {
      success: false,
      error: {
        code: 'VALIDATION_ERROR',
        message: 'Request validation failed',
        details: err.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      },
      requestId,
    };
    res.status(400).json(body);
    return;
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === 'P2002') {
      const body: ErrorResponseBody = {
        success: false,
        error: {
          code: 'RESOURCE_CONFLICT',
          message: 'A resource with the given unique identifier already exists',
        },
        requestId,
      };
      res.status(409).json(body);
      return;
    }

    if (err.code === 'P2025') {
      const body: ErrorResponseBody = {
        success: false,
        error: {
          code: 'RESOURCE_NOT_FOUND',
          message: 'Requested resource was not found',
        },
        requestId,
      };
      res.status(404).json(body);
      return;
    }
  }

  if (isMalformedJsonError(err)) {
    const body: ErrorResponseBody = {
      success: false,
      error: {
        code: 'INVALID_JSON',
        message: 'Malformed JSON request payload',
      },
      requestId,
    };
    res.status(400).json(body);
    return;
  }

  logger.error(
    {
      err,
      requestId,
      method: req.method,
      path: req.originalUrl,
    },
    'Unhandled error in request pipeline'
  );

  const body: ErrorResponseBody = {
    success: false,
    error: {
      code: 'INTERNAL_SERVER_ERROR',
      message: 'An unexpected internal error occurred',
    },
    requestId,
  };
  res.status(500).json(body);
}
