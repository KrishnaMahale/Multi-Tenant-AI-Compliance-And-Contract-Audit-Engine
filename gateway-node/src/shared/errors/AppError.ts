/**
 * Typed operational HTTP error class for predictable API error responses.
 */
export class AppError extends Error {
  public readonly statusCode: number;
  public readonly code: string;
  public readonly isOperational: boolean;
  public readonly details?: unknown;

  constructor(
    statusCode: number,
    code: string,
    message: string,
    details?: unknown,
    isOperational = true
  ) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
    this.isOperational = isOperational;
    if (details !== undefined) {
      this.details = details;
    }

    Object.setPrototypeOf(this, new.target.prototype);
    Error.captureStackTrace(this, this.constructor);
  }

  public static badRequest(
    message = 'Bad request',
    code = 'BAD_REQUEST',
    details?: unknown
  ): AppError {
    return new AppError(400, code, message, details);
  }

  public static unauthorized(
    message = 'Authentication required',
    code = 'UNAUTHORIZED',
    details?: unknown
  ): AppError {
    return new AppError(401, code, message, details);
  }

  public static forbidden(
    message = 'Insufficient permissions',
    code = 'FORBIDDEN',
    details?: unknown
  ): AppError {
    return new AppError(403, code, message, details);
  }

  public static notFound(
    message = 'Resource not found',
    code = 'NOT_FOUND',
    details?: unknown
  ): AppError {
    return new AppError(404, code, message, details);
  }

  public static conflict(
    message = 'Resource conflict',
    code = 'CONFLICT',
    details?: unknown
  ): AppError {
    return new AppError(409, code, message, details);
  }
}
