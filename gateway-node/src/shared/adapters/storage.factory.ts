import { env } from '../../config/env.js';
import type { StorageProvider } from '../interfaces/storage.port.js';
import { LocalStorageAdapter } from './localStorage.adapter.js';
import { S3StorageAdapter } from './s3Storage.adapter.js';

function createStorageProvider(): StorageProvider {
  if (env.STORAGE_DRIVER === 's3') {
    return new S3StorageAdapter();
  }
  return new LocalStorageAdapter();
}

/**
 * Singleton storage provider selected via `env.STORAGE_DRIVER`.
 */
export const storageProvider: StorageProvider = createStorageProvider();
