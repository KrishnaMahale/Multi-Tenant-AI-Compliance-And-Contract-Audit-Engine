import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  LocalStorageAdapter,
  resolveSafeLocalPath,
  signLocalStorageUrl,
  verifyLocalStorageSignature,
} from '../../src/shared/adapters/localStorage.adapter.js';
import { AppError } from '../../src/shared/errors/AppError.js';

describe('LocalStorageAdapter', () => {
  const adapter = new LocalStorageAdapter();

  it('generates and verifies HMAC-SHA256 signed upload and download URLs', async () => {
    const key = 'tenants/t1/policies/p1/policy.pdf';
    const upload = await adapter.generateUploadUrl({
      storageKey: key,
      mimeType: 'application/pdf',
      fileSizeBytes: 1024,
      expiresInSeconds: 300,
    });

    const parsedUpload = new URL(`http://localhost${upload.uploadUrl}`);
    const expires = Number(parsedUpload.searchParams.get('expires'));
    const sig = parsedUpload.searchParams.get('sig') ?? '';

    expect(upload.method).toBe('PUT');
    expect(upload.storageKey).toBe(key);
    expect(verifyLocalStorageSignature('PUT', key, expires, sig)).toBe(true);
    expect(verifyLocalStorageSignature('GET', key, expires, sig)).toBe(false);

    const downloadUrl = await adapter.generateDownloadUrl({
      storageKey: key,
      expiresInSeconds: 300,
    });
    const parsedDownload = new URL(`http://localhost${downloadUrl}`);
    const dlExpires = Number(parsedDownload.searchParams.get('expires'));
    const dlSig = parsedDownload.searchParams.get('sig') ?? '';

    expect(verifyLocalStorageSignature('GET', key, dlExpires, dlSig)).toBe(
      true
    );
  });

  it('rejects expired or tampered signatures', () => {
    const key = 'tenants/t1/policies/p1/policy.pdf';
    const expiredAt = Math.floor(Date.now() / 1000) - 60;
    const expiredSig = signLocalStorageUrl('PUT', key, expiredAt);

    expect(verifyLocalStorageSignature('PUT', key, expiredAt, expiredSig)).toBe(
      false
    );

    const validFuture = Math.floor(Date.now() / 1000) + 300;
    const validSig = signLocalStorageUrl('PUT', key, validFuture);
    expect(
      verifyLocalStorageSignature('PUT', key, validFuture, `${validSig}tampered`)
    ).toBe(false);
  });

  it('rejects path-traversal storage keys', async () => {
    expect(() => resolveSafeLocalPath('../../etc/passwd')).toThrowError(
      AppError
    );

    await expect(
      adapter.generateUploadUrl({
        storageKey: '../../etc/passwd',
        mimeType: 'application/pdf',
        fileSizeBytes: 100,
      })
    ).rejects.toThrowError(AppError);

    const safe = resolveSafeLocalPath('tenants/t1/policies/p1/doc.pdf');
    expect(safe.endsWith(path.join('tenants', 't1', 'policies', 'p1', 'doc.pdf'))).toBe(
      true
    );
  });
});
