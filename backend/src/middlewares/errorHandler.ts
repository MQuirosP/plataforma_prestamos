import type { NextFunction, Request, Response } from 'express';
import { ZodError } from 'zod';
import { logger } from '../services/logger';
import { AppError } from '../utils/AppError';

/**
 * Handles unmatched API routes with a consistent 404 JSON response.
 */
export function notFoundHandler(_req: Request, _res: Response, next: NextFunction): void {
  next(new AppError(404, 'Ruta no encontrada', 'ROUTE_NOT_FOUND'));
}

/**
 * Centralized error handler preserving `{ error: string }` for frontend toast compatibility,
 * while exposing optional `code` and `details` for structured handling.
 */
export function errorHandler(err: any, req: Request, res: Response, _next: NextFunction): void {
  const userId = (req as any).user?.id ?? null;

  if (err instanceof AppError) {
    if (err.statusCode >= 500) {
      logger.error({ err: err.message, userId, path: req.path, method: req.method }, 'AppError');
    } else {
      logger.warn({ err: err.message, code: err.code, userId }, 'AppError');
    }

    res.status(err.statusCode).json({
      error: err.message,
      ...(err.code ? { code: err.code } : {}),
      ...(err.details !== undefined ? { details: err.details } : {}),
    });
    return;
  }

  if (err instanceof ZodError) {
    res.status(400).json({
      error: 'Datos de entrada inválidos',
      code: 'VALIDATION_ERROR',
      details: err.flatten().fieldErrors,
    });
    return;
  }

  // Handle common Prisma Errors proactively
  if (err?.code === 'P2025') {
    logger.warn({ err: err.message, userId }, 'Prisma Record not found (P2025)');
    res.status(404).json({ error: 'Recurso no encontrado', code: 'NOT_FOUND' });
    return;
  }

  if (err?.code === 'P2002') {
    logger.warn({ err: err.message, userId }, 'Prisma Unique constraint failed (P2002)');
    res.status(409).json({ error: 'El registro ya existe o hay un conflicto de duplicado.', code: 'CONFLICT' });
    return;
  }

  if (err?.code === 'P2003') {
    logger.warn({ err: err.message, userId }, 'Prisma Foreign key constraint failed (P2003)');
    res.status(409).json({
      error: 'La operación no se puede completar porque afectaría registros relacionados.',
      code: 'CONFLICT',
    });
    return;
  }

  if (err?.code === 'P2000') {
    logger.warn({ err: err.message, userId }, 'Prisma Value too long (P2000)');
    res.status(400).json({ error: 'Uno de los valores proporcionados es demasiado largo.', code: 'VALIDATION_ERROR' });
    return;
  }

  logger.error(
    {
      err: { message: err?.message, stack: err?.stack, code: err?.code },
      method: req.method,
      url: req.url,
      userId,
    },
    'Unhandled server error',
  );

  res.status(500).json({ error: 'Error interno del servidor', code: 'INTERNAL_ERROR' });
}
