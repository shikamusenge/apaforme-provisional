import http from 'node:http';
import { config } from './config.js';
import { app } from './app.js';
import { initSocket } from './socket.js';
import { prisma } from './lib/prisma.js';
import { ensureAdmin } from './seed.js';

const httpServer = http.createServer(app);
initSocket(httpServer);

const PORT = config.port;

httpServer.listen(PORT, async () => {
  try {
    const admin = await ensureAdmin();
    console.log(`[server] API + Socket.IO on http://localhost:${PORT}`);
    console.log(`[server] Admin login: ${admin.username}`);
  } catch (err) {
    console.error('[server] Failed to bootstrap:', err);
  }
});

// Graceful shutdown
const shutdown = async (): Promise<void> => {
  await prisma.$disconnect();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);