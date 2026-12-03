import { PrismaClient } from '@prisma/client';
import { logger } from './logger.js';

function createPrismaClient(): PrismaClient {
  const client = new PrismaClient({
    log: [
      { emit: 'event', level: 'query' },
      { emit: 'event', level: 'error' },
    ],
  });

  client.$on('query', (event) => {
    logger.debug(
      {
        durationMs: event.duration,
        query: event.query,
      },
      'Prisma query executed'
    );
  });

  client.$on('error', (event) => {
    logger.error(
      {
        target: event.target,
        message: event.message,
      },
      'Prisma client error'
    );
  });

  return client;
}

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
};

/**
 * Singleton PrismaClient instance shared across the gateway.
 */
export const prisma: PrismaClient = globalForPrisma.prisma ?? createPrismaClient();

if (process.env.NODE_ENV !== 'production') {
  globalForPrisma.prisma = prisma;
}

/**
 * Establishes and verifies the PostgreSQL connection via Prisma.
 */
export async function connectDatabase(): Promise<void> {
  await prisma.$connect();
  logger.info('Database connection established');
}

/**
 * Gracefully closes the Prisma database connection pool.
 */
export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
  logger.info('Database connection closed');
}
