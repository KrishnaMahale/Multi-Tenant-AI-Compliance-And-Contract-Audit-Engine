import { z } from 'zod';

export const inviteUserSchema = z.object({
  email: z.string().trim().toLowerCase().email('Invalid email address'),
  fullName: z.string().trim().min(2, 'Full name must be at least 2 characters'),
  role: z.enum(['AUDITOR', 'VIEWER']),
  temporaryPassword: z
    .string()
    .min(10, 'Temporary password must be at least 10 characters'),
});

export const updateUserRoleParamsSchema = z.object({
  userId: z.string().uuid('Invalid userId format'),
});

export const updateUserRoleBodySchema = z
  .object({
    role: z.enum(['ADMIN', 'AUDITOR', 'VIEWER']).optional(),
    isActive: z.boolean().optional(),
  })
  .refine(
    (data) => data.role !== undefined || data.isActive !== undefined,
    {
      message: 'At least one of role or isActive must be provided',
    }
  );

export type InviteUserInput = z.infer<typeof inviteUserSchema>;
export type UpdateUserRoleParams = z.infer<typeof updateUserRoleParamsSchema>;
export type UpdateUserRoleInput = z.infer<typeof updateUserRoleBodySchema>;
