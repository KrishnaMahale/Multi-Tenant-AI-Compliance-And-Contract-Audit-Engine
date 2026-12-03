import pino, { type Logger } from 'pino';
import { env } from './env.js';

function resolveLogLevel(): string {
  switch (env.NODE_ENV) {
    case 'development':
      return 'debug';
    case 'test':
      return 'silent';
    case 'production':
      return 'info';
  }
}

/**
 * Application-wide structured Pino logger with ISO timestamps and sensitive field redaction.
 */
export const logger: Logger = pino({
  level: resolveLogLevel(),
  timestamp: pino.stdTimeFunctions.isoTime,
  redact: {
    paths: [
      'req.headers.authorization',
      '*.password',
      '*.passwordHash',
      '*.token',
    ],
    censor: '[REDACTED]',
  },
  ...(env.NODE_ENV === 'development'
    ? {
        transport: {
          target: 'pino-pretty',
          options: {
            colorize: true,
            translateTime: 'SYS:standard',
            ignore: 'pid,hostname',
          },
        },
      }
    : {}),
});
