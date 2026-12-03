import { z } from 'zod';
import {
  ALLOWED_DOCUMENT_MIME_TYPES,
  MAX_DOCUMENT_SIZE_BYTES,
} from '../policies/policies.schema.js';

export const initiateContractUploadSchema = z.object({
  title: z.string().trim().min(2, 'Title must be at least 2 characters'),
  counterpartyName: z.string().trim().min(1).max(255).optional(),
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

export const contractIdParamsSchema = z.object({
  id: z.string().uuid('Invalid contract ID format'),
});

export const listContractsQuerySchema = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z
    .enum(['PENDING_UPLOAD', 'UPLOADED', 'PROCESSING', 'INDEXED', 'FAILED'])
    .optional(),
});

export type InitiateContractUploadInput = z.infer<
  typeof initiateContractUploadSchema
>;
export type ContractIdParams = z.infer<typeof contractIdParamsSchema>;
export type ListContractsQuery = z.infer<typeof listContractsQuerySchema>;
