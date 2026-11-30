import express, { type Express, type Request, type Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';

/**
 * Express application factory.
 * Configures core middleware, mounts health check and feature routes,
 * and registers centralized error handling without binding to a port.
 */
export function createApp(): Express {
  const app = express();

  app.use(helmet());
  app.use(cors());
  app.use(express.json());

  app.get('/health', (_req: Request, res: Response) => {
    res.status(200).json({
      status: 'ok',
      service: 'gateway-node',
    });
  });

  // Feature module routes and centralized errorHandler will be mounted here.

  return app;
}
