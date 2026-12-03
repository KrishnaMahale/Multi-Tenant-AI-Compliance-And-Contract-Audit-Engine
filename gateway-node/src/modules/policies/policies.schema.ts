import { z } from 'zod';

export const ALLOWED_DOCUMENT_MIME_TYPES = [
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
] as const;

export const MAX_DOCUMENT_SIZE_BYTES = 26_214_400; // 25 MB

export const initiatePolicyUploadSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters'),
  fileName: z.string().trim().min(1, 'File name is required').max(255),
  mimeType: z.enum(ALLOWED_DOCUMENT_MIME_TYPES, {
    errorMap: () => ({
      message: 'Only PDF and DOCX files are supported',
    }),
  }),
  fileSizeBytes: z
    .number()
    .int()
    .positive('File size must be positive')
    .max(MAX_DOCUMENT_SIZE_BYTES, 'File size must not exceed 25 MB'),
});

export const policyIdParamsSchema = z.object({
  id: z.string().uuid('Invalid policy ID format'),
});

export const listPoliciesQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z
    .enum(['PENDING_UPLOAD', 'UPLOADED', 'PROCESSING', 'INDEXED', 'FAILED'])
    .optional(),
});

export type InitiatePolicyUploadInput = z.infer<
  typeof initiatePolicyUploadSchema
>;
export type PolicyIdParams = z.infer<typeof policyIdParamsSchema>;
export type ListPoliciesQuery = z.infer<typeof listPoliciesQuerySchema>;
