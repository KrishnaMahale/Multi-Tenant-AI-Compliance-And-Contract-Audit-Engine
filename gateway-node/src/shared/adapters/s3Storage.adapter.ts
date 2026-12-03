import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { env } from '../../config/env.js';
import type {
  PresignedUploadResult,
  StorageProvider,
  StoredObjectMetadata,
} from '../interfaces/storage.port.js';

function createS3Client(): S3Client {
  const config: S3ClientConfig = {
    region: env.AWS_REGION,
  };

  if (env.AWS_ENDPOINT_URL) {
    config.endpoint = env.AWS_ENDPOINT_URL;
    config.forcePathStyle = true;
  }

  if (env.AWS_ACCESS_KEY_ID && env.AWS_SECRET_ACCESS_KEY) {
    config.credentials = {
      accessKeyId: env.AWS_ACCESS_KEY_ID,
      secretAccessKey: env.AWS_SECRET_ACCESS_KEY,
    };
  }

  return new S3Client(config);
}

const s3Client = createS3Client();

/**
 * AWS S3 (and LocalStack S3-compatible) implementation of `StorageProvider`.
 */
export class S3StorageAdapter implements StorageProvider {
  public async generateUploadUrl(params: {
    storageKey: string;
    mimeType: string;
    fileSizeBytes: number;
    expiresInSeconds?: number;
  }): Promise<PresignedUploadResult> {
    const expiresInSeconds =
      params.expiresInSeconds ?? env.UPLOAD_URL_TTL_SECONDS;

    const command = new PutObjectCommand({
      Bucket: env.S3_BUCKET_NAME,
      Key: params.storageKey,
      ContentType: params.mimeType,
      ContentLength: params.fileSizeBytes,
    });

    const uploadUrl = await getSignedUrl(s3Client, command, {
      expiresIn: expiresInSeconds,
    });

    return {
      uploadUrl,
      storageKey: params.storageKey,
      expiresInSeconds,
      method: 'PUT',
      requiredHeaders: {
        'Content-Type': params.mimeType,
      },
    };
  }

  public async generateDownloadUrl(params: {
    storageKey: string;
    expiresInSeconds?: number;
  }): Promise<string> {
    const expiresInSeconds =
      params.expiresInSeconds ?? env.UPLOAD_URL_TTL_SECONDS;

    const command = new GetObjectCommand({
      Bucket: env.S3_BUCKET_NAME,
      Key: params.storageKey,
    });

    return getSignedUrl(s3Client, command, {
      expiresIn: expiresInSeconds,
    });
  }

  public async headObject(storageKey: string): Promise<StoredObjectMetadata> {
    try {
      const response = await s3Client.send(
        new HeadObjectCommand({
          Bucket: env.S3_BUCKET_NAME,
          Key: storageKey,
        })
      );

      return {
        exists: true,
        ...(response.ContentLength !== undefined
          ? { contentLength: response.ContentLength }
          : {}),
        ...(response.ContentType !== undefined
          ? { contentType: response.ContentType }
          : {}),
      };
    } catch (err: unknown) {
      const s3Err = err as {
        name?: string;
        $metadata?: { httpStatusCode?: number };
      };
      if (
        s3Err.name === 'NotFound' ||
        s3Err.$metadata?.httpStatusCode === 404
      ) {
        return { exists: false };
      }
      throw err;
    }
  }

  public async deleteObject(storageKey: string): Promise<void> {
    await s3Client.send(
      new DeleteObjectCommand({
        Bucket: env.S3_BUCKET_NAME,
        Key: storageKey,
      })
    );
  }
}
