import {
  SendMessageCommand,
  SQSClient,
  type SQSClientConfig,
} from '@aws-sdk/client-sqs';
import { env } from '../../config/env.js';
import { AppError } from '../errors/AppError.js';
import type { JobEnvelope, QueueProvider } from '../interfaces/queue.port.js';

function createSqsClient(): SQSClient {
  const config: SQSClientConfig = {
    region: env.AWS_REGION,
  };

  if (env.AWS_ENDPOINT_URL) {
    config.endpoint = env.AWS_ENDPOINT_URL;
  }

  if (env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY) {
    config.credentials = {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    };
  }

  return new SQSClient(config);
}

const sqsClient = createSqsClient();

/**
 * AWS SQS-backed QueueProvider publishing JSON JobEnvelopes to `env.SQS_QUEUE_URL`.
 */
export class SqsQueueAdapter implements QueueProvider {
  public async enqueue(job: JobEnvelope): Promise<void> {
    if (!env.SQS_QUEUE_URL) {
      throw new AppError(
        500,
        'QUEUE_NOT_CONFIGURED',
        'SQS_QUEUE_URL must be configured when QUEUE_DRIVER=sqs',
        undefined,
        false
      );
    }

    await sqsClient.send(
      new SendMessageCommand({
        QueueUrl: env.SQS_QUEUE_URL,
        MessageBody: JSON.stringify(job),
      })
    );
  }
}
