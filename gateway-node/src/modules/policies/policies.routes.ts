import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import * as policiesController from './policies.controller.js';
import {
  initiatePolicyUploadSchema,
  listPoliciesQuerySchema,
  policyIdParamsSchema,
} from './policies.schema.js';

export const policyRoutes: Router = Router();

policyRoutes.use(authenticate, tenantContext);

policyRoutes.post(
  '/upload-url',
  authorize('ADMIN', 'AUDITOR'),
  validateRequest({ body: initiatePolicyUploadSchema }),
  policiesController.initiateUpload
);

policyRoutes.post(
  '/:id/confirm',
  authorize('ADMIN', 'AUDITOR'),
  validateRequest({ params: policyIdParamsSchema }),
  policiesController.confirmUpload
);

policyRoutes.get(
  '/',
  validateRequest({ query: listPoliciesQuerySchema }),
  policiesController.listPolicies
);

policyRoutes.get(
  '/:id',
  validateRequest({ params: policyIdParamsSchema }),
  policiesController.getPolicyById
);

policyRoutes.delete(
  '/:id',
  authorize('ADMIN'),
  validateRequest({ params: policyIdParamsSchema }),
  policiesController.deletePolicy
);
