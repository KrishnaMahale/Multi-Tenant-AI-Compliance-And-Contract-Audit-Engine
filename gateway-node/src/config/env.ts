import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_EXPIRES_IN: z.string().min(1).default('15m'),
  CORS_ORIGIN: z.string().min(1).default('http://localhost:3000'),
  STORAGE_DRIVER: z.enum(['local', 's3']).default('local'),
  LOCAL_STORAGE_DIR: z.string().min(1).default('./local_storage'),
  AWS_REGION: z.string().min(1).default('us-east-1'),
  AWS_ENDPOINT_URL: z.string().optional(),
  AWS_ACCESS_KEY_ID: z.string().optional(),
  AWS_SECRET_ACCESS_KEY: z.string().optional(),
  S3_BUCKET_NAME: z.string().min(1).default('clauseguard-documents'),
  UPLOAD_URL_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  WORKER_URL: z.string().url().default('http://localhost:8000'),
  INTERNAL_SERVICE_SECRET: z
    .string()
    .min(32, 'INTERNAL_SERVICE_SECRET must be at least 32 characters'),
  REDIS_URL: z.string().min(1).default('redis://localhost:6379'),
  QUEUE_DRIVER: z.enum(['redis', 'sqs']).default('redis'),
  SQS_QUEUE_URL: z.string().optional(),
  AUDIT_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
});

export type Env = z.infer<typeof envSchema>;

function loadEnv(): Env {
  const parsed = envSchema.safeParse(process.env);

  if (!parsed.success) {
    const errorPayload = {
      level: 'fatal',
      msg: 'Environment validation failed',
      timestamp: new Date().toISOString(),
      issues: parsed.error.issues.map((issue) => ({
        path: issue.path.join('.'),
        message: issue.message,
      })),
    };
    process.stderr.write(`${JSON.stringify(errorPayload)}\n`);
    process.exit(1);
  }

  return parsed.data;
}

export const env: Env = loadEnv();
