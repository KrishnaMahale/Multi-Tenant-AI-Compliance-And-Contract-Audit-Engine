import type { NextFunction, Request, Response } from 'express';
import { logger } from '../../config/logger.js';
import { createRedisSubscriber, redisClient } from '../../config/redis.js';
import { AppError } from '../../shared/errors/AppError.js';
import type {
  AuditIdParams,
  CreateAuditInput,
  ListAuditsQuery,
} from './audits.schema.js';
import * as auditsService from './audits.service.js';

const HEARTBEAT_INTERVAL_MS = 15_000;

function isTerminalStage(payload: string): boolean {
  try {
    const parsed = JSON.parse(payload) as { stage?: unknown };
    return parsed.stage === 'COMPLETED' || parsed.stage === 'FAILED';
  } catch {
    return false;
  }
}

/**
 * Handles `POST /api/v1/audits`.
 */
export async function createAudit(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const { contractId } = req.body as CreateAuditInput;
    const rawHeader = req.headers['idempotency-key'];
    const idempotencyKey = Array.isArray(rawHeader)
      ? rawHeader[0]
      : rawHeader;

    const result = await auditsService.createAudit(
      req.user.tenantId,
      req.user.userId,
      contractId,
      idempotencyKey
    );

    res.status(result.created ? 202 : 200).json({
      success: true,
      data: result.auditJob,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `GET /api/v1/audits`.
 */
export async function listAudits(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const query = req.query as unknown as ListAuditsQuery;
    const result = await auditsService.listAudits(req.user.tenantId, query);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `GET /api/v1/audits/:id`.
 */
export async function getAuditById(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const { id } = req.params as AuditIdParams;
    const result = await auditsService.getAuditById(req.user.tenantId, id);

    res.status(200).json({
      success: true,
      data: result,
    });
  } catch (err: unknown) {
    next(err);
  }
}

/**
 * Handles `GET /api/v1/audits/:id/stream` (Server-Sent Events via Redis Pub/Sub).
 */
export async function streamAuditProgress(
  req: Request,
  res: Response,
  next: NextFunction
): Promise<void> {
  try {
    if (!req.user) {
      next(AppError.unauthorized('Missing or invalid authorization token'));
      return;
    }

    const { id } = req.params as AuditIdParams;
    const tenantId = req.user.tenantId;
    const auditJob = await auditsService.getAuditById(tenantId, id);

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders();

    if (auditJob.status === 'COMPLETED' || auditJob.status === 'FAILED') {
      const terminalEvent = JSON.stringify({
        audit_job_id: auditJob.id,
        stage: auditJob.status,
        progress_pct: auditJob.status === 'COMPLETED' ? 100 : 0,
        message:
          auditJob.summary ??
          auditJob.errorMessage ??
          `Audit job ${auditJob.status.toLowerCase()}`,
        timestamp: new Date().toISOString(),
      });
      res.write(`data: ${terminalEvent}\n\n`);
      res.end();
      return;
    }

    const channel = `audit:progress:${tenantId}:${auditJob.id}`;
    const snapshotKey = `audit:progress:snapshot:${tenantId}:${auditJob.id}`;
    const subscriber = createRedisSubscriber();
    let closed = false;

    const cleanup = (): void => {
      if (closed) {
        return;
      }
      closed = true;
      clearInterval(heartbeatTimer);
      void subscriber
        .unsubscribe(channel)
        .catch(() => undefined)
        .finally(() => {
          void subscriber.quit().catch(() => undefined);
        });
    };

    const heartbeatTimer = setInterval(() => {
      if (!closed) {
        res.write(': heartbeat\n\n');
      }
    }, HEARTBEAT_INTERVAL_MS);
    heartbeatTimer.unref();

    req.on('close', cleanup);

    subscriber.on('message', (incomingChannel: string, message: string) => {
      if (closed || incomingChannel !== channel) {
        return;
      }
      res.write(`data: ${message}\n\n`);
      if (isTerminalStage(message)) {
        cleanup();
        res.end();
      }
    });

    await subscriber.subscribe(channel);

    const snapshot = await redisClient.get(snapshotKey);
    if (snapshot && !closed) {
      res.write(`data: ${snapshot}\n\n`);
      if (isTerminalStage(snapshot)) {
        cleanup();
        res.end();
      }
    }
  } catch (err: unknown) {
    logger.error({ err, requestId: req.requestId }, 'SSE stream error');
    next(err);
  }
}
