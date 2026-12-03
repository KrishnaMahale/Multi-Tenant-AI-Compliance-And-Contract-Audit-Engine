/**
 * Result returned when issuing a presigned or signed upload URL.
 */
export interface PresignedUploadResult {
  uploadUrl: string;
  storageKey: string;
  expiresInSeconds: number;
  method: 'PUT';
  requiredHeaders: Record<string, string>;
}

/**
 * Metadata returned when checking an object's existence in storage.
 */
export interface StoredObjectMetadata {
  exists: boolean;
  contentLength?: number;
  contentType?: string;
}

/**
 * Storage port interface abstracting local disk and S3-compatible object storage.
 */
export interface StorageProvider {
  generateUploadUrl(params: {
    storageKey: string;
    mimeType: string;
    fileSizeBytes: number;
    expiresInSeconds?: number;
  }): Promise<PresignedUploadResult>;

  generateDownloadUrl(params: {
    storageKey: string;
    expiresInSeconds?: number;
  }): Promise<string>;

  headObject(storageKey: string): Promise<StoredObjectMetadata>;

  deleteObject(storageKey: string): Promise<void>;
}
