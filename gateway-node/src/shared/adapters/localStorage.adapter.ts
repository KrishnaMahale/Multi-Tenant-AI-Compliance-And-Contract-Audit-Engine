import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { env } from '../../config/env.js';
import { AppError } from '../errors/AppError.js';
import type {
  PresignedUploadResult,
  StorageProvider,
  StoredObjectMetadata,
} from '../interfaces/storage.port.js';

export type LocalStorageMethod = 'PUT' | 'GET';

/**
 * Generates an HMAC-SHA256 signature for local storage signed URLs.
 */
export function signLocalStorageUrl(
  method: LocalStorageMethod,
  storageKey: string,
  expires: number
): string {
  const payload = `${method}:${storageKey}:${expires}`;
  return crypto
    .createHmac('sha256', env.JWT_SECRET)
    .update(payload)
    .digest('hex');
}

/**
 * Verifies an HMAC-SHA256 signature and expiration timestamp for local storage URLs.
 */
export function verifyLocalStorageSignature(
  method: LocalStorageMethod,
  storageKey: string,
  expires: number,
  signature: string
): boolean {
  const nowSeconds = Math.floor(Date.now() / 1000);
  if (!Number.isFinite(expires) || expires < nowSeconds) {
    return false;
  }

  const expected = signLocalStorageUrl(method, storageKey, expires);
  const expectedBuf = Buffer.from(expected, 'utf8');
  const providedBuf = Buffer.from(signature, 'utf8');

  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }

  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

/**
 * Resolves a storageKey inside the configured LOCAL_STORAGE_DIR, throwing
 * an AppError if the path escapes the base directory.
 */
export function resolveSafeLocalPath(storageKey: string): string {
  const baseDir = path.resolve(env.LOCAL_STORAGE_DIR);
  const targetPath = path.resolve(baseDir, storageKey);

  if (!targetPath.startsWith(`${baseDir}${path.sep}`)) {
    throw AppError.badRequest('Invalid storage key', 'INVALID_STORAGE_KEY');
  }

  return targetPath;
}

/**
 * Local filesystem implementation of `StorageProvider` using HMAC-signed URLs
 * so client upload/download flows mirror S3 presigned URLs.
 */
export class LocalStorageAdapter implements StorageProvider {
  public async generateUploadUrl(params: {
    storageKey: string;
    mimeType: string;
    fileSizeBytes: number;
    expiresInSeconds?: number;
  }): Promise<PresignedUploadResult> {
    resolveSafeLocalPath(params.storageKey);

    const expiresInSeconds =
      params.expiresInSeconds ?? env.UPLOAD_URL_TTL_SECONDS;
    const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const sig = signLocalStorageUrl('PUT', params.storageKey, expires);

    const uploadUrl = `/api/v1/storage/local?key=${encodeURIComponent(
      params.storageKey
    )}&expires=${expires}&sig=${sig}`;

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
    resolveSafeLocalPath(params.storageKey);

    const expiresInSeconds =
      params.expiresInSeconds ?? env.UPLOAD_URL_TTL_SECONDS;
    const expires = Math.floor(Date.now() / 1000) + expiresInSeconds;
    const sig = signLocalStorageUrl('GET', params.storageKey, expires);

    return `/api/v1/storage/local?key=${encodeURIComponent(
      params.storageKey
    )}&expires=${expires}&sig=${sig}`;
  }

  public async headObject(storageKey: string): Promise<StoredObjectMetadata> {
    const filePath = resolveSafeLocalPath(storageKey);

    try {
      const stats = await fs.stat(filePath);
      if (!stats.isFile()) {
        return { exists: false };
      }
      return {
        exists: true,
        contentLength: stats.size,
      };
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
        return { exists: false };
      }
      throw err;
    }
  }

  public async deleteObject(storageKey: string): Promise<void> {
    const filePath = resolveSafeLocalPath(storageKey);

    try {
      await fs.unlink(filePath);
    } catch (err: unknown) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') {
        throw err;
      }
    }
  }
}
