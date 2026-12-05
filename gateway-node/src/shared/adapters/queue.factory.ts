import { env } from '../../config/env.js';
import type { QueueProvider } from '../interfaces/queue.port.js';
import { RedisQueueAdapter } from './redisQueue.adapter.js';
import { SqsQueueAdapter } from './sqsQueue.adapter.js';

function createQueueProvider(): QueueProvider {
  if (env.QUEUE_DRIVER === 'sqs') {
    return new SqsQueueAdapter();
  }
  return new RedisQueueAdapter();
}

/**
 * Singleton job queue provider selected via `env.QUEUE_DRIVER`.
 */
export const jobQueue: QueueProvider = createQueueProvider();
