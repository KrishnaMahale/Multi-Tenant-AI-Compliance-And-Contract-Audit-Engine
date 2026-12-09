import type { ApiResponse, PresignedUploadResult } from '../types/api.ts';

export const API_BASE_URL: string =
  import.meta.env.VITE_API_BASE_URL ?? 'http://localhost:4000/api/v1';

export const TOKEN_STORAGE_KEY = 'clauseguard_token';
export const SESSION_EXPIRED_EVENT = 'clauseguard:session-expired';

export class ApiClientError extends Error {
  public readonly status: number;
  public readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiClientError';
    this.status = status;
    this.code = code;
  }
}

export async function apiRequest<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const token = localStorage.getItem(TOKEN_STORAGE_KEY);
  const headers = new Headers(options.headers);

  if (!headers.has('Content-Type') && options.body !== undefined) {
    headers.set('Content-Type', 'application/json');
  }
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  const response = await fetch(`${API_BASE_URL}${normalizedPath}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
  }

  const payload = (await response.json()) as ApiResponse<T>;

  if (!response.ok || !payload.success || payload.data === undefined) {
    throw new ApiClientError(
      response.status,
      payload.error?.code ?? 'API_ERROR',
      payload.error?.message ?? `Request failed with status ${response.status}`
    );
  }

  return payload.data;
}

export async function uploadFileToPresignedUrl(
  upload: PresignedUploadResult,
  file: File
): Promise<void> {
  const targetUrl = upload.uploadUrl.startsWith('/')
    ? `${new URL(API_BASE_URL).origin}${upload.uploadUrl}`
    : upload.uploadUrl;

  const response = await fetch(targetUrl, {
    method: upload.method,
    headers: upload.requiredHeaders,
    body: file,
  });

  if (!response.ok) {
    throw new ApiClientError(
      response.status,
      'UPLOAD_FAILED',
      `Binary upload failed with status ${response.status}`
    );
  }
}
