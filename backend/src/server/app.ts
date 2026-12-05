import express, { Request, Response } from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import pinoHttp from 'pino-http';
import apiRouter from '../routes/api';
import { env } from '../core/env';
import { logger } from '../services/logger';
import { errorHandler, notFoundHandler } from '../middlewares/errorHandler';

/**
 * Creates and configures the Express application without binding to a network port.
 * Enables in-memory HTTP testing via Supertest alongside production server startup.
 */
export function createApp() {
  const app = express();
  app.set('trust proxy', 1);

  // Security HTTP headers
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      contentSecurityPolicy: false, // CSP managed by frontend / Cloudflare edge
    }),
  );

  const rawOrigins = env.ALLOWED_ORIGINS
    ? env.ALLOWED_ORIGINS.split(',').map((o) => o.trim())
    : [];
  const allowedOrigins = Array.from(
    new Set(
      [
        'http://localhost:4200',
        'https://loans-cat.pages.dev',
        'https://loans-cat.mquirosp78.workers.dev',
        'https://plataforma-prestamos.pages.dev',
        ...rawOrigins,
      ].filter(Boolean),
    ),
  );

  // HTTP request logger — one compact line per request
  app.use(
    pinoHttp({
      logger,
      customSuccessMessage: (req: any, res: any, responseTime: number) =>
        `${req.method} ${req.url} → ${res.statusCode} (${responseTime}ms)`,
      customErrorMessage: (req: any, res: any, err: Error) =>
        `${req.method} ${req.url} → ${res.statusCode} [${err.message}]`,
      autoLogging: {
        ignore: (req) => req.url === '/health',
      },
      customLogLevel: (_req: any, res: any, err: any) => {
        if (err || res.statusCode >= 500) return 'error';
        if (res.statusCode >= 400) return 'warn';
        return 'info';
      },
      serializers: {
        req: () => undefined as any,
        res: () => undefined as any,
      },
    }),
  );

  // CORS
  app.use(
    cors({
      origin: (origin, callback) => {
        if (
          !origin ||
          allowedOrigins.includes(origin) ||
          origin.endsWith('.pages.dev') ||
          origin.endsWith('.workers.dev')
        ) {
          callback(null, true);
        } else {
          logger.warn({ origin }, 'CORS blocked request from disallowed origin');
          callback(new Error('Bloqueado por seguridad industrial CORS - Cat-Loan'));
        }
      },
      credentials: true,
      methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
      allowedHeaders: ['Authorization', 'Content-Type', 'X-Requested-With', 'Accept'],
      optionsSuccessStatus: 200,
    }),
  );

  // JSON parsing (5mb limit accommodates base64 client document payloads)
  app.use(express.json({ limit: '5mb' }));

  // Rate limiters (enabled in production only to avoid blocking local dev/testing)
  if (env.NODE_ENV === 'production') {
    const generalLimiter = rateLimit({
      windowMs: 15 * 60 * 1000,
      max: 500,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        error: 'Demasiadas peticiones desde esta IP. Bloqueo de seguridad industrial activado. Reintente más tarde.',
      },
      statusCode: 429,
    });

    const strictAuthLimiter = rateLimit({
      windowMs: 1 * 60 * 1000,
      max: 20,
      standardHeaders: true,
      legacyHeaders: false,
      message: {
        error: 'Demasiadas peticiones desde esta IP. Bloqueo de seguridad industrial activado. Reintente más tarde.',
      },
      statusCode: 429,
    });

    app.use('/api/auth', strictAuthLimiter);
    app.use('/api', generalLimiter);
  }

  // Health check
  app.get('/health', (_req: Request, res: Response) => {
    res.json({ status: 'online', timestamp: new Date(), service: 'loan-saas-backend' });
  });

  // API routes
  app.use('/api', apiRouter);

  // 404 & Centralized Error Handler
  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
}
