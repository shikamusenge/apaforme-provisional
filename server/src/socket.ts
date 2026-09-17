import http from 'node:http';
import { Server } from 'socket.io';
import jwt from 'jsonwebtoken';
import { config } from './config.js';

let io: Server | null = null;
const onlinePcs = new Map<string, string>(); // pcCode -> socketId

export function initSocket(httpServer: http.Server): Server {
  io = new Server(httpServer, {
    cors: { origin: config.clientOrigin.split(',').map((s) => s.trim()) },
  });

  io.on('connection', (socket) => {
    const { token } = socket.handshake.auth as { token?: string };

    if (!token) {
      socket.disconnect(true);
      return;
    }

    try {
      const payload = jwt.verify(token, config.jwtSecret) as {
        role: string;
        pcCode?: string;
        adminId?: string;
      };

      if (payload.role === 'pc' && payload.pcCode) {
        const pcCode = payload.pcCode;
        socket.join(`pc:${pcCode}`);
        socket.join('pcs');
        onlinePcs.set(pcCode, socket.id);
        socket.emit('pc:welcome', { pcCode });
      } else if (payload.role === 'admin') {
        socket.join('admins');
      } else {
        socket.disconnect(true);
        return;
      }
    } catch {
      socket.disconnect(true);
      return;
    }

    socket.on('disconnect', () => {
      for (const [code, id] of onlinePcs) {
        if (id === socket.id) onlinePcs.delete(code);
      }
    });
  });

  return io;
}

export function getIo(): Server {
  if (!io) throw new Error('Socket not initialised');
  return io;
}

export function isPcOnline(pcCode: string): boolean {
  return onlinePcs.has(pcCode);
}

export function emitToPc(pcCode: string, event: string, data: unknown): void {
  if (io) io.to(`pc:${pcCode}`).emit(event, data);
}

export function emitToAllPcs(event: string, data: unknown): void {
  if (io) io.to('pcs').emit(event, data);
}

export function emitToAdmins(event: string, data: unknown): void {
  if (io) io.to('admins').emit(event, data);
}