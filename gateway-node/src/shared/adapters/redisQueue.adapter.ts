import { redisClient } from '../../config/redis.js';
import type { JobEnvelope, QueueProvider } from '../interfaces/queue.port.js';

export const REDIS_JOBS_QUEUE_KEY = 'clauseguard:jobs:queue';

/**
 * Redis list-backed QueueProvider using LPUSH onto `clauseguard:jobs:queue`.
 */
export class RedisQueueAdapter implements QueueProvider {
  public async enqueue(job: JobEnvelope): Promise<void> {
    await redisClient.lpush(REDIS_JOBS_QUEUE_KEY, JSON.stringify(job));
  }
}
