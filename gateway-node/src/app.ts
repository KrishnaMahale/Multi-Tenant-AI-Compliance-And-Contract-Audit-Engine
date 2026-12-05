import cors from 'cors';
import express, {
  type Express,
  type NextFunction,
  type Request,
  type Response,
} from 'express';
import helmet from 'helmet';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { prisma } from './config/prisma.js';
import { errorHandler } from './middleware/errorHandler.js';
import { requestId } from './middleware/requestId.js';
import { auditRoutes } from './modules/audits/audits.routes.js';
import { authRoutes } from './modules/auth/auth.routes.js';
import { contractRoutes } from './modules/contracts/contracts.routes.js';
import { policyRoutes } from './modules/policies/policies.routes.js';
import { localStorageRoutes } from './modules/storage/localStorage.routes.js';
import { tenantRoutes } from './modules/tenants/tenants.routes.js';
import { AppError } from './shared/errors/AppError.js';

function requestLogger(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  const startTime = process.hrtime.bigint();

  res.on('finish', () => {
    const durationMs =
      Number(process.hrtime.bigint() - startTime) / 1_000_000;
    logger.info(
      {
        requestId: req.requestId,
        method: req.method,
        path: req.originalUrl,
        statusCode: res.statusCode,
        durationMs: Number(durationMs.toFixed(2)),
      },
      'HTTP request completed'
    );
  });

  next();
}

/**
 * Express application factory.
 * Configures security, CORS, JSON parsing, correlation IDs, request logging,
 * health check, 404 handling, and centralized error handling.
 */
export function createApp(): Express {
  const app = express();

  app.use(helmet());
  app.use(cors({ origin: env.CORS_ORIGIN }));
  app.use(express.json({ limit: '1mb' }));
  app.use(requestId);
  app.use(requestLogger);

  app.get('/health', async (req: Request, res: Response) => {
    const uptime = process.uptime();
    try {
      await prisma.$queryRaw`SELECT 1`;
      res.status(200).json({
        status: 'ok',
        database: 'connected',
        uptime,
      });
    } catch (err: unknown) {
      logger.error(
        { err, requestId: req.requestId },
        'Health check database probe failed'
      );
      res.status(503).json({
        status: 'error',
        database: 'disconnected',
        uptime,
      });
    }
  });

  app.use('/api/v1/auth', authRoutes);
  app.use('/api/v1/tenants', tenantRoutes);
  if (env.STORAGE_DRIVER === 'local') {
    app.use('/api/v1/storage', localStorageRoutes);
  }
  app.use('/api/v1/policies', policyRoutes);
  app.use('/api/v1/contracts', contractRoutes);
  app.use('/api/v1/audits', auditRoutes);

  app.use((req: Request, _res: Response, next: NextFunction) => {
    next(AppError.notFound(`Route ${req.method} ${req.originalUrl} not found`));
  });

  app.use(errorHandler);

  return app;
}
