import { z } from 'zod';

export const createAuditSchema = z.object({
  contractId: z.string().uuid('Invalid contractId format'),
});

export const auditIdParamsSchema = z.object({
  id: z.string().uuid('Invalid audit job ID format'),
});

export const listAuditsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z
    .enum(['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED'])
    .optional(),
});

export type CreateAuditInput = z.infer<typeof createAuditSchema>;
export type AuditIdParams = z.infer<typeof auditIdParamsSchema>;
export type ListAuditsQuery = z.infer<typeof listAuditsQuerySchema>;
