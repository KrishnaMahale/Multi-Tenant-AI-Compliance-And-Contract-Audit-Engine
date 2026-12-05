import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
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
