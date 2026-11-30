import express from 'express';
import { resolve } from 'node:path';
import { config } from './config.js';
import { attachUser } from './middleware/auth.js';
import { errorHandler, notFoundHandler } from './middleware/errors.js';
import { adminRouter } from './routes/admin.routes.js';
import { authRouter } from './routes/auth.routes.js';
import { publicRouter } from './routes/public.routes.js';
import { studentsRouter } from './routes/students.routes.js';
import { teachersRouter } from './routes/teachers.routes.js';

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Frame-Options', 'SAMEORIGIN');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: https:; connect-src 'self'; object-src 'none'; frame-src 'self'; base-uri 'self'; frame-ancestors 'self'",
    );
    next();
  });

  app.use(express.json({ limit: '32kb' }));
  app.use(attachUser);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, mode: config.dbMode, status: 'healthy' });
  });
  app.use('/api/auth', authRouter);
  app.use('/api/public', publicRouter);
  app.use('/api/students', studentsRouter);
  app.use('/api/teachers', teachersRouter);
  app.use('/api/admin', adminRouter);
  app.use('/api', notFoundHandler);

  app.use(
    express.static(resolve(config.root, 'public'), {
      index: 'index.html',
      extensions: ['html'],
      maxAge: config.isProduction ? '1h' : 0,
    }),
  );
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
