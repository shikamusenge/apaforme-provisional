import type { IncomingHttpHeaders } from 'node:http';
import jwt from 'jsonwebtoken';
import { config } from '../config.js';
import { AppError } from './errors.js';

/** Verify the station (PC) bearer token and return the machine code it stands for. */
export function parsePcToken(req: { headers: IncomingHttpHeaders }): { pcCode: string } {
  const header = req.headers.authorization;
  const token = (Array.isArray(header) ? header[0] : header)?.replace(/^Bearer\s+/i, '');
  if (!token) throw new AppError(401, 'Not authenticated');
  const payload = jwt.verify(token, config.jwtSecret) as { pcCode: string; role: string };
  if (payload.role !== 'pc') throw new AppError(401, 'Not a PC token');
  return { pcCode: payload.pcCode };
}
