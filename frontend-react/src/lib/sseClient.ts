import type { AuditProgressEvent } from '../types/api.ts';
import { API_BASE_URL } from './apiClient.ts';

/**
 * Streams real-time SSE audit progress frames using fetch + ReadableStream
 * (instead of native EventSource) so Authorization Bearer headers are supported.
 * Returns a cleanup function that aborts the stream.
 */
export function streamAuditProgress(
  auditId: string,
  token: string,
  onEvent: (event: AuditProgressEvent) => void,
  onError: (error: Error) => void
): () => void {
  const controller = new AbortController();

  const run = async (): Promise<void> => {
    try {
      const response = await fetch(
        `${API_BASE_URL}/audits/${encodeURIComponent(auditId)}/stream`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'text/event-stream',
          },
          signal: controller.signal,
        }
      );

      if (!response.ok || !response.body) {
        throw new Error(`SSE connection failed with status ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder('utf-8');
      let buffer = '';

      while (true) {
        const { value, done } = await reader.read();
        if (done) {
          break;
        }

        buffer += decoder.decode(value, { stream: true });
        const normalized = buffer.replace(/\r\n/g, '\n');
        const frames = normalized.split('\n\n');
        buffer = frames.pop() ?? '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          for (const line of lines) {
            if (line.startsWith(':') || line.trim().length === 0) {
              continue;
            }
            if (line.startsWith('data:')) {
              const jsonText = line.slice('data:'.length).trim();
              if (jsonText.length === 0) {
                continue;
              }
              const parsed = JSON.parse(jsonText) as AuditProgressEvent;
              onEvent(parsed);
              if (parsed.stage === 'COMPLETED' || parsed.stage === 'FAILED') {
                controller.abort();
                return;
              }
            }
          }
        }
      }
    } catch (err: unknown) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      if (err instanceof Error) {
        onError(err);
      } else {
        onError(new Error('Unknown SSE stream error'));
      }
    }
  };

  void run();

  return () => {
    controller.abort();
  };
}
