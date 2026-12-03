import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { authorize } from '../../middleware/authorize.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import * as tenantsController from './tenants.controller.js';
import {
  inviteUserSchema,
  updateUserRoleBodySchema,
  updateUserRoleParamsSchema,
} from './tenants.schema.js';

export const tenantRoutes: Router = Router();

tenantRoutes.use(authenticate, tenantContext);

tenantRoutes.post(
  '/users',
  authorize('ADMIN'),
  validateRequest({ body: inviteUserSchema }),
  tenantsController.inviteUser
);

tenantRoutes.get('/users', tenantsController.listUsers);

tenantRoutes.patch(
  '/users/:userId/role',
  authorize('ADMIN'),
  validateRequest({
    params: updateUserRoleParamsSchema,
    body: updateUserRoleBodySchema,
  }),
  tenantsController.updateUserRole
);
