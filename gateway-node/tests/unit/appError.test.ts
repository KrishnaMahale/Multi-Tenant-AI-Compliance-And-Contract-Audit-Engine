import { describe, expect, it } from 'vitest';
import { AppError } from '../../src/shared/errors/AppError.js';

describe('AppError', () => {
  it('constructs operational errors with statusCode, code, and details', () => {
    const err = new AppError(422, 'UNPROCESSABLE', 'Invalid payload', {
      field: 'email',
    });

    expect(err).toBeInstanceOf(Error);
    expect(err).toBeInstanceOf(AppError);
    expect(err.statusCode).toBe(422);
    expect(err.code).toBe('UNPROCESSABLE');
    expect(err.message).toBe('Invalid payload');
    expect(err.isOperational).toBe(true);
    expect(err.details).toEqual({ field: 'email' });
  });

  it('provides static factory helpers for common HTTP errors', () => {
    expect(AppError.badRequest('bad').statusCode).toBe(400);
    expect(AppError.unauthorized('unauth').statusCode).toBe(401);
    expect(AppError.forbidden('forbid').statusCode).toBe(403);
    expect(AppError.notFound('missing').statusCode).toBe(404);
    expect(AppError.conflict('dup').statusCode).toBe(409);
  });
});
