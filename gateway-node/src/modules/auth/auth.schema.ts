import { z } from 'zod';

const SLUG_REGEX = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const registerTenantSchema = z.object({
  tenantName: z.string().trim().min(2, 'Tenant name must be at least 2 characters'),
  tenantSlug: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, 'Tenant slug must be at least 2 characters')
    .max(63, 'Tenant slug must be at most 63 characters')
    .regex(
      SLUG_REGEX,
      'Tenant slug must contain only lowercase alphanumeric characters and hyphens'
    ),
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters'),
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(10, 'Password must be at least 10 characters'),
});

export const loginSchema = z.object({
  tenantSlug: z.string().trim().toLowerCase().min(1, 'Tenant slug is required'),
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  password: z.string().min(1, 'Password is required'),
});

export type RegisterTenantInput = z.infer<typeof registerTenantSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
