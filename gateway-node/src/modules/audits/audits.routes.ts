import { Router } from 'express';
import { env } from '../../config/env.js';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantRateLimiter } from '../../middleware/rateLimiter.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import * as auditsController from './audits.controller.js';
import {
  auditIdParamsSchema,
  createAuditSchema,
  listAuditsQuerySchema,
} from './audits.schema.js';

export const auditRoutes: Router = Router();

auditRoutes.use(authenticate, tenantContext);

auditRoutes.post(
  '/',
  authorize('ADMIN', 'AUDITOR'),
  tenantRateLimiter({
    windowMs: 60_000,
    maxRequests: env.AUDIT_RATE_LIMIT_MAX,
    keyPrefix: 'rl:audit-create',
  }),
  validateRequest({ body: createAuditSchema }),
  auditsController.createAudit
);

auditRoutes.get(
  '/',
  validateRequest({ query: listAuditsQuerySchema }),
  auditsController.listAudits
);

auditRoutes.get(
  '/:id',
  validateRequest({ params: auditIdParamsSchema }),
  auditsController.getAuditById
);

auditRoutes.get(
  '/:id/stream',
  validateRequest({ params: auditIdParamsSchema }),
  auditsController.streamAuditProgress
);
