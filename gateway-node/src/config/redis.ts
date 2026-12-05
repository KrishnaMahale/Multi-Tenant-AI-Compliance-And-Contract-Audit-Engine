import { Redis } from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

function createClient(name: string): Redis {
  const client = new Redis(env.REDIS_URL, {
    maxRetriesPerRequest: null,
    enableReadyCheck: true,
    lazyConnect: false,
  });

  client.on('error', (err: Error) => {
    logger.error({ err, redisClient: name }, 'Redis client error');
  });

  return client;
}

/**
 * Primary Redis client for rate limiting, job queueing, and key-value lookups.
 */
export const redisClient: Redis = createClient('primary');

/**
 * Factory creating a dedicated Redis connection for Pub/Sub SUBSCRIBE mode.
 */
export function createRedisSubscriber(): Redis {
  return createClient('subscriber');
}

/**
 * Gracefully closes the primary Redis connection during server shutdown.
 */
export async function disconnectRedis(): Promise<void> {
  if (redisClient.status !== 'end') {
    await redisClient.quit();
    logger.info('Primary Redis connection closed');
  }
}
