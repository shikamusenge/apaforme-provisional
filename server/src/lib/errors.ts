export class AppError extends Error {
  statusCode: number;
  details?: unknown;

  constructor(statusCode: number, message: string, details?: unknown) {
    super(message);
    this.statusCode = statusCode;
    this.details = details;
  }
}

import type { NextFunction, Request, Response } from 'express';

export const notFound = (_req: Request, res: Response): void => {
  res.status(404).json({ success: false, message: 'Route not found' });
};

export const errorHandler = (
  err: unknown,
  _req: Request,
  res: Response,
  _next: NextFunction,
): void => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({ success: false, message: err.message, details: err.details });
    return;
  }

  console.error(err);

  // Prisma known errors
  const prismaErr = err as { code?: string };
  if (prismaErr.code === 'P2002') {
    res.status(409).json({ success: false, message: 'A record with that value already exists.' });
    return;
  }
  if (prismaErr.code === 'P2025') {
    res.status(404).json({ success: false, message: 'Record not found.' });
    return;
  }

  res.status(500).json({ success: false, message: 'Internal server error' });
};