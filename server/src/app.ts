import express from 'express';
import cors from 'cors';
import path from 'node:path';
import type { Server } from 'node:http';
import rateLimit from 'express-rate-limit';
import { config } from './config.js';
import { errorHandler, notFound } from './lib/errors.js';

import authRoutes from './routes/authRoutes.js';
import candidateRoutes from './routes/candidateRoutes.js';
import questionRoutes from './routes/questionRoutes.js';
import examRoutes from './routes/examRoutes.js';
import adminPcRoutes from './routes/adminPcRoutes.js';
import monitorRoutes from './routes/monitorRoutes.js';
import pcRoutes from './routes/pcRoutes.js';
import { learningRouter } from './routes/learningRoutes.js';
import { adminLessonsRouter, lessonsRouter } from './routes/lessonRoutes.js';
import { adminCoursesRouter, coursesRouter } from './routes/courseRoutes.js';
import studentRouter from './routes/studentRoutes.js';
import adminPaymentsRouter from './routes/paymentRoutes.js';
import adminUserRoutes from './routes/adminUserRoutes.js';
import analyticsRoutes from './routes/analyticsRoutes.js';
import paymentsCallbackRouter from './routes/paymentCallback.js';

export const app = express();

app.use(
  cors({
    origin: config.clientOrigin.split(',').map((s) => s.trim()),
    credentials: true,
  }),
);
app.use(express.json({ limit: '5mb' }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 600,
  standardHeaders: true,
  legacyHeaders: false,
});
app.use('/api', apiLimiter);

// Static uploads (candidate photos, question images are served from client/public)
app.use('/uploads', express.static(path.join(config.uploadsDir, 'uploads')));

app.get('/api/health', (_req, res) => {
  res.json({ success: true, uptime: process.uptime(), ts: new Date().toISOString() });
});

app.use('/api/auth', authRoutes);
app.use('/api/admin/candidates', candidateRoutes);
app.use('/api/admin/questions', questionRoutes);
app.use('/api/admin/exams', examRoutes);
app.use('/api/admin/pcs', adminPcRoutes);
app.use('/api/admin/monitor', monitorRoutes);
app.use('/api/admin/analytics', analyticsRoutes);
app.use('/api/lessons', lessonsRouter);
app.use('/api/admin/lessons', adminLessonsRouter);
app.use('/api/courses', coursesRouter);
app.use('/api/admin/courses', adminCoursesRouter);
app.use('/api/pc', pcRoutes);
app.use('/api/pc', learningRouter);
app.use('/api/student', studentRouter);
app.use('/api/admin/payments', adminPaymentsRouter);
app.use('/api/admin/users', adminUserRoutes);
// Public gateway webhooks — must stay outside /api/admin and the student auth.
app.use('/api/payments', paymentsCallbackRouter);

app.use(notFound);
app.use(errorHandler);

export function attachSocketServer(httpServer: Server): void {
  void httpServer;
}