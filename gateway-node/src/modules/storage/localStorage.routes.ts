import fs from 'node:fs';
import fsPromises from 'node:fs/promises';
import path from 'node:path';
import {
  type NextFunction,
  type Request,
  type Response,
  Router,
} from 'express';
import { z } from 'zod';
import {
  resolveSafeLocalPath,
  verifyLocalStorageSignature,
} from '../../shared/adapters/localStorage.adapter.js';
import { AppError } from '../../shared/errors/AppError.js';

const MAX_FILE_SIZE_BYTES = 26_214_400; // 25 MB

const signedQuerySchema = z.object({
  key: z.string().min(1),
  expires: z.coerce.number().int().positive(),
  sig: z.string().min(1),
});

export const localStorageRoutes: Router = Router();

localStorageRoutes.put(
  '/local',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { key, expires, sig } = signedQuerySchema.parse(req.query);

      if (!verifyLocalStorageSignature('PUT', key, expires, sig)) {
        next(AppError.forbidden('Invalid or expired upload signature'));
        return;
      }

      const filePath = resolveSafeLocalPath(key);
      await fsPromises.mkdir(path.dirname(filePath), { recursive: true });

      const writeStream = fs.createWriteStream(filePath);
      let bytesWritten = 0;
      let aborted = false;

      req.on('data', (chunk: Buffer) => {
        if (aborted) {
          return;
        }
        bytesWritten += chunk.length;
        if (bytesWritten > MAX_FILE_SIZE_BYTES) {
          aborted = true;
          writeStream.destroy();
          req.unpipe(writeStream);
          void fsPromises.unlink(filePath).catch(() => undefined);
          next(
            AppError.badRequest(
              'File exceeds maximum allowed size of 25 MB',
              'FILE_TOO_LARGE'
            )
          );
        }
      });

      writeStream.on('error', (err: Error) => {
        if (!aborted) {
          aborted = true;
          next(err);
        }
      });

      writeStream.on('finish', () => {
        if (!aborted) {
          res.status(200).json({
            success: true,
            data: {
              storageKey: key,
              bytesWritten,
            },
          });
        }
      });

      req.on('error', (err: Error) => {
        if (!aborted) {
          aborted = true;
          writeStream.destroy();
          void fsPromises.unlink(filePath).catch(() => undefined);
          next(err);
        }
      });

      req.pipe(writeStream);
    } catch (err: unknown) {
      next(err);
    }
  }
);

localStorageRoutes.get(
  '/local',
  async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      const { key, expires, sig } = signedQuerySchema.parse(req.query);

      if (!verifyLocalStorageSignature('GET', key, expires, sig)) {
        next(AppError.forbidden('Invalid or expired download signature'));
        return;
      }

      const filePath = resolveSafeLocalPath(key);

      try {
        const stats = await fsPromises.stat(filePath);
        if (!stats.isFile()) {
          next(AppError.notFound('File not found'));
          return;
        }
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
          next(AppError.notFound('File not found'));
          return;
        }
        throw err;
      }

      const readStream = fs.createReadStream(filePath);
      readStream.on('error', (err: Error) => {
        next(err);
      });
      readStream.pipe(res);
    } catch (err: unknown) {
      next(err);
    }
  }
);
