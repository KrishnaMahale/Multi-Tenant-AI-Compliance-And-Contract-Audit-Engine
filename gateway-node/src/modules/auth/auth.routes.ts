import { Router } from 'express';
import { authenticate } from '../../middleware/authenticate.js';
import { tenantContext } from '../../middleware/tenantContext.js';
import { validateRequest } from '../../middleware/validateRequest.js';
import * as authController from './auth.controller.js';
import { loginSchema, registerTenantSchema } from './auth.schema.js';

export const authRoutes: Router = Router();

authRoutes.post(
  '/register-tenant',
  validateRequest({ body: registerTenantSchema }),
  authController.registerTenant
);

authRoutes.post(
  '/login',
  validateRequest({ body: loginSchema }),
  authController.login
);

authRoutes.get('/me', authenticate, tenantContext, authController.getMe);
