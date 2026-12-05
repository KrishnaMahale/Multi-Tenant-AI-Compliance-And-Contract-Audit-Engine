import crypto from 'node:crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import { redisClient } from '../config/redis.js';
import { AppError } from '../shared/errors/AppError.js';

export interface TenantRateLimiterOptions {
  windowMs: number;
  maxRequests: number;
  keyPrefix: string;
}

const SLIDING_WINDOW_LUA = `
local key = KEYS[1]
local now = tonumber(ARGV[1])
local window_ms = tonumber(ARGV[2])
local max_requests = tonumber(ARGV[3])
local member = ARGV[4]

redis.call('ZREMRANGEBYSCORE', key, 0, now - window_ms)
local current = redis.call('ZCARD', key)
if current >= max_requests then
  local oldest = redis.call('ZRANGE', key, 0, 0, 'WITHSCORES')
  local retry_after_ms = window_ms
  if oldest[2] ~= nil then
    retry_after_ms = math.max(1000, window_ms - (now - tonumber(oldest[2])))
  end
  return {0, current, retry_after_ms}
end

redis.call('ZADD', key, now, member)
redis.call('PEXPIRE', key, window_ms)
return {1, current + 1, 0}
`;

/**
 * Atomic Redis ZSET sliding-window rate limiter scoped per authenticated tenant.
 */
export function tenantRateLimiter(
  options: TenantRateLimiterOptions
): RequestHandler {
  return async (
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> => {
    try {
      if (!req.user) {
        next(AppError.unauthorized('Missing or invalid authorization token'));
        return;
      }

      const key = `${options.keyPrefix}:${req.user.tenantId}`;
      const now = Date.now();
      const member = `${now}:${crypto.randomUUID()}`;

      const rawResult = (await redisClient.eval(
        SLIDING_WINDOW_LUA,
        1,
        key,
        String(now),
        String(options.windowMs),
        String(options.maxRequests),
        member
      )) as [number, number, number];

      const allowed = Number(rawResult[0]);
      const count = Number(rawResult[1]);
      const retryAfterMs = Number(rawResult[2]);

      const remaining = Math.max(0, options.maxRequests - count);
      res.setHeader('X-RateLimit-Limit', String(options.maxRequests));
      res.setHeader('X-RateLimit-Remaining', String(remaining));

      if (allowed === 0) {
        const retryAfterSeconds = Math.ceil(retryAfterMs / 1000);
        res.setHeader('Retry-After', String(retryAfterSeconds));
        next(
          new AppError(
            429,
            'RATE_LIMIT_EXCEEDED',
            'Rate limit exceeded for tenant'
          )
        );
        return;
      }

      next();
    } catch (err: unknown) {
      next(err);
    }
  };
}
