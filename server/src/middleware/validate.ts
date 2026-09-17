import type { NextFunction, Request, Response } from 'express';
import { AppError } from '../lib/errors.js';

/**
 * Middleware factory that validates the request body against a function.
 * Pass `(value) => parsed | throws` so we avoid a zod dependency in routes.
 */
export const validateBody =
  <T>(fn: (value: unknown) => T) =>
  (req: Request, _res: Response, next: NextFunction): void => {
    try {
      req.body = fn(req.body);
      next();
    } catch (err) {
      next(new AppError(400, (err as Error).message));
    }
  };