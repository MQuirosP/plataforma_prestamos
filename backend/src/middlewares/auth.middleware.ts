import { Request, Response, NextFunction } from 'express';
import { prisma, isUsingMemoryStore } from '../services/db';
import * as jwt from 'jsonwebtoken';
import { Role } from '@prisma/client';
import { logger } from '../services/logger';
import { env } from '../core/env';

const JWT_SECRET = env.JWT_SECRET;


export interface AuthenticatedRequest extends Request {
  user?: {
    id: string;
    nombre: string;
    email?: string;
    rol: 'ADMIN' | 'PRESTAMISTA' | 'COBRADOR';
    prestamistaId?: string;
    isImpersonating?: boolean;
    originalRol?: 'ADMIN' | 'PRESTAMISTA' | 'COBRADOR';
    adminId?: string;
  };
}

export async function authMiddleware(req: any, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;

  if (!authHeader) {
    return res.status(401).json({ error: 'Bearer token required' });
  }

  const token = authHeader.split(' ')[1];
  if (!token) {
    return res.status(401).json({ error: 'Bearer token required' });
  }

  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    
    // Si estamos en memoria ignoramos la DB
    if (isUsingMemoryStore()) {
      req.user = decoded;
      return next();
    }

    // Verificar estado de suspensión en la DB real (Kill Switch)
    const userDb = await prisma.user.findUnique({
      where: { id: decoded.id }
    });

    if (!userDb) {
      logger.warn({ userId: decoded.id, url: req.url }, 'Auth rejected: user not found in DB');
      return res.status(401).json({ error: 'Usuario no encontrado' });
    }

    if (userDb.rol === Role.PRESTAMISTA) {
      if (userDb.suspendido) {
        logger.warn({ userId: userDb.id, username: userDb.username }, 'Auth rejected: lender account suspended');
        return res.status(403).json({ error: 'Su suscripción se encuentra suspendida. Contacte al administrador.' });
      }
      if (userDb.isTrial && !userDb.paymentDate && userDb.fechaPruebaFin && new Date() > new Date(userDb.fechaPruebaFin)) {
        logger.warn({ userId: userDb.id, username: userDb.username }, 'Auth rejected: trial period expired');
        return res.status(403).json({ 
          code: 'TRIAL_EXPIRED',
          error: 'Su período de prueba (Demo) ha finalizado. Contacte al administrador para activar su plan oficial.' 
        });
      }
    }

    if (userDb.rol === Role.COBRADOR) {
      if (userDb.suspendido) {
        logger.warn({ userId: userDb.id, prestamistaId: userDb.prestamistaId }, 'Auth rejected: cobrador account suspended');
        return res.status(403).json({ error: 'Su cuenta de cobrador se encuentra suspendida. Contacte a su administrador.' });
      }
      if (userDb.prestamistaId) {
        const prestamistaDb = await prisma.user.findUnique({
          where: { id: userDb.prestamistaId }
        });
        if (prestamistaDb?.suspendido) {
          logger.warn({ userId: userDb.id, prestamistaId: userDb.prestamistaId }, 'Auth rejected: cobrador parent lender suspended');
          return res.status(403).json({ error: 'La suscripción de su administrador se encuentra suspendida.' });
        }
        if (prestamistaDb?.isTrial && !prestamistaDb.paymentDate && prestamistaDb.fechaPruebaFin && new Date() > new Date(prestamistaDb.fechaPruebaFin)) {
          logger.warn({ userId: userDb.id, prestamistaId: userDb.prestamistaId }, 'Auth rejected: cobrador parent lender trial expired');
          return res.status(403).json({ 
            code: 'TRIAL_EXPIRED',
            error: 'El período de prueba de su administrador ha finalizado.' 
          });
        }
      }
    }

    req.user = {
      ...decoded,
      rol: userDb.rol // Priorizamos el rol de la base de datos por si cambió
    };
    logger.debug({ userId: userDb.id, rol: userDb.rol, url: req.url }, 'Auth OK');
    next();
  } catch (err: any) {
    logger.warn({ err: err.message, url: req.url }, 'Auth rejected: invalid or expired token');
    return res.status(401).json({ error: 'Token inválido o expirado' });
  }
}
