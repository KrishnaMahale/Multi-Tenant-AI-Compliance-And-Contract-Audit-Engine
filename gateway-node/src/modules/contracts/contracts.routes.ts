import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import * as contractsController from './contracts.controller.js';
import {
  contractIdParamsSchema,
  initiateContractUploadSchema,
  listContractsQuerySchema,
} from './contracts.schema.js';

export const contractRoutes: Router = Router();

contractRoutes.use(authenticate, tenantContext);

contractRoutes.post(
  '/upload-url',
  authorize('ADMIN', 'AUDITOR'),
  validateRequest({ body: initiateContractUploadSchema }),
  contractsController.initiateUpload
);

contractRoutes.post(
  '/:id/confirm',
  authorize('ADMIN', 'AUDITOR'),
  validateRequest({ params: contractIdParamsSchema }),
  contractsController.confirmUpload
);

contractRoutes.get(
  '/',
  validateRequest({ query: listContractsQuerySchema }),
  contractsController.listContracts
);

contractRoutes.get(
  '/:id',
  validateRequest({ params: contractIdParamsSchema }),
  contractsController.getContractById
);

contractRoutes.delete(
  '/:id',
  authorize('ADMIN'),
  validateRequest({ params: contractIdParamsSchema }),
  contractsController.deleteContract
);
