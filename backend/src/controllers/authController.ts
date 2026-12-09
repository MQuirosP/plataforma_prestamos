import { Request, Response, NextFunction } from 'express';
import { prisma, isUsingMemoryStore, inMemoryStore } from '../services/db';
import * as bcrypt from 'bcryptjs';
import * as jwt from 'jsonwebtoken';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';
import * as crypto from 'crypto';
import { Role } from '@prisma/client';
import { logger } from '../services/logger';
import { sanitizeUsername } from '../services/validation';

function parseCookies(req: Request): Record<string, string> {
  const list: Record<string, string> = {};
  const cookieHeader = req.headers.cookie;
  if (!cookieHeader) return list;

  cookieHeader.split(';').forEach(cookie => {
    const parts = cookie.split('=');
    const name = parts.shift()?.trim();
    if (name) {
      list[name] = decodeURIComponent(parts.join('='));
    }
  });
  return list;
}

function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function getRefreshCookieOptions(isProd: boolean, expires?: Date) {
  return {
    httpOnly: true,
    secure: isProd,
    sameSite: (isProd ? 'none' : 'lax') as 'none' | 'lax',
    path: '/',
    ...(expires ? { expires } : {}),
  };
}

import { env } from '../core/env';

const JWT_SECRET = env.JWT_SECRET;
const ACCESS_TOKEN_EXPIRY = env.ACCESS_TOKEN_EXPIRY;
const REFRESH_TOKEN_EXPIRY_DAYS = env.REFRESH_TOKEN_EXPIRY_DAYS;

export async function login(req: Request, res: Response, next: NextFunction) {
  let { username, password } = req.body;

  if (!username || !password) {
    return res.status(400).json({ error: 'Username y contraseña son obligatorios' });
  }

  const cleanUsername = sanitizeUsername(username);
  if (!cleanUsername) {
    return res.status(400).json({ error: 'Username inválido' });
  }

  password = password.trim();

  try {
    const user = await prisma.user.findUnique({
      where: { username: cleanUsername },
      include: { subscriptions: true }
    });

    if (!user) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    const valid = await bcrypt.compare(password, user.password);
    if (!valid) {
      return res.status(401).json({ error: 'Credenciales inválidas' });
    }

    // Si es prestamista o cobrador, verificar suspensión
    if (user.rol === Role.PRESTAMISTA && user.suspendido) {
      return res.status(403).json({ error: 'Su suscripción se encuentra suspendida. Contacte al administrador.' });
    }

    if (user.rol === Role.COBRADOR && user.suspendido) {
      return res.status(403).json({ error: 'Su cuenta de cobrador se encuentra suspendida. Contacte a su administrador.' });
    }
    
    if (user.rol === Role.COBRADOR && user.prestamistaId) {
      const prestamista = await prisma.user.findUnique({ where: { id: user.prestamistaId } });
      if (prestamista?.suspendido) {
        return res.status(403).json({ error: 'La suscripción de su administrador se encuentra suspendida.' });
      }
    }

    const token = jwt.sign(
      {
        id: user.id,
        email: user.email,
        nombre: user.nombre,
        rol: user.rol,
        prestamistaId: user.prestamistaId
      },
      JWT_SECRET,
      { expiresIn: ACCESS_TOKEN_EXPIRY as any }
    );

    const refreshRaw = crypto.randomBytes(40).toString('hex');
    const tokenHashed = hashToken(refreshRaw);
    const expiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

    if (isUsingMemoryStore()) {
      inMemoryStore.refreshTokens.push({
        id: Math.random().toString(),
        token: tokenHashed,
        userId: user.id,
        expiresAt,
        createdAt: new Date()
      });
    } else {
      await prisma.refreshToken.create({
        data: {
          token: tokenHashed,
          userId: user.id,
          expiresAt
        }
      });
    }

    const isProd = env.NODE_ENV === 'production';
    res.cookie('refresh_token', refreshRaw, getRefreshCookieOptions(isProd, expiresAt));

    const activeSub = user.subscriptions[user.subscriptions.length - 1];

    return res.json({
      token,
      user,
      subscription: activeSub
    });
  } catch (err: any) { next(err); }
}

export async function changePassword(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const userId = req.user?.id;
  if (!userId) return res.status(401).json({ error: 'No autorizado' });

  const { oldPassword, newPassword } = req.body;
  if (!oldPassword || !newPassword) {
    return res.status(400).json({ error: 'La contraseña actual y la nueva son requeridas' });
  }

  if (newPassword.trim().length < 6) {
    return res.status(400).json({ error: 'La nueva contraseña debe tener al menos 6 caracteres' });
  }

  try {
    if (isUsingMemoryStore()) {
      const user = inMemoryStore.users.find(u => u.id === userId);
      if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });

      const valid = await bcrypt.compare(oldPassword.trim(), (user as any).password);
      if (!valid) {
        return res.status(400).json({ error: 'La contraseña actual es incorrecta' });
      }

      const hash = await bcrypt.hash(newPassword.trim(), 10);
      (user as any).password = hash;
      return res.json({ success: true, message: 'Contraseña cambiada exitosamente' });
    }

    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) return res.status(404).json({ error: 'Usuario no encontrado' });

    const valid = await bcrypt.compare(oldPassword.trim(), user.password);
    if (!valid) {
      return res.status(400).json({ error: 'La contraseña actual es incorrecta' });
    }

    const hash = await bcrypt.hash(newPassword.trim(), 10);
    await prisma.user.update({
      where: { id: userId },
      data: { password: hash }
    });

    return res.json({ success: true, message: 'Contraseña cambiada exitosamente' });
  } catch (err: any) { next(err); }
}

export async function refresh(req: Request, res: Response, next: NextFunction) {
  const cookies = parseCookies(req);
  const refreshToken = cookies['refresh_token'] || (typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined);

  if (!refreshToken) {
    logger.warn({ hasCookieHeader: Boolean(req.headers.cookie) }, 'Refresh rejected: missing_refresh_token');
    return res.status(401).json({ error: 'Refresh token missing' });
  }

  const incomingHash = hashToken(refreshToken);

  try {
    let tokenDb: any = null;

    if (isUsingMemoryStore()) {
      tokenDb = inMemoryStore.refreshTokens.find(t => t.token === incomingHash);
    } else {
      tokenDb = await prisma.refreshToken.findUnique({
        where: { token: incomingHash },
        include: { user: { include: { subscriptions: true } } }
      });
    }

    if (!tokenDb || new Date() > new Date(tokenDb.expiresAt)) {
      if (tokenDb) {
        logger.warn({ userId: tokenDb.userId }, 'Refresh rejected: token_expired');
        // Token expirado: revocar únicamente este token
        if (isUsingMemoryStore()) {
          inMemoryStore.refreshTokens = inMemoryStore.refreshTokens.filter(t => t.id !== tokenDb.id);
        } else {
          await prisma.refreshToken.delete({ where: { id: tokenDb.id } }).catch(() => {});
        }
      } else {
        logger.warn('Refresh rejected: token_not_found');
      }
      return res.status(401).json({ error: 'Refresh token expired or invalid' });
    }

    // Rotate Refresh Token: Eliminar token usado inmediatamente
    if (isUsingMemoryStore()) {
      inMemoryStore.refreshTokens = inMemoryStore.refreshTokens.filter(t => t.id !== tokenDb.id);
    } else {
      await prisma.refreshToken.delete({ where: { id: tokenDb.id } });
    }

    let user: any = null;
    if (isUsingMemoryStore()) {
      user = inMemoryStore.users.find(u => u.id === tokenDb.userId);
    } else {
      user = tokenDb.user;
    }

    if (!user) {
      return res.status(401).json({ error: 'Usuario no encontrado' });
    }

    if (user.rol === Role.PRESTAMISTA && user.suspendido) {
      return res.status(403).json({ error: 'Su suscripción se encuentra suspendida. Contacte al administrador.' });
    }

    if (user.rol === Role.COBRADOR && user.suspendido) {
      return res.status(403).json({ error: 'Su cuenta de cobrador se encuentra suspendida. Contacte a su administrador.' });
    }

    if (user.rol === Role.COBRADOR && user.prestamistaId) {
      let prestamista: any = null;
      if (isUsingMemoryStore()) {
        prestamista = inMemoryStore.users.find(u => u.id === user.prestamistaId);
      } else {
        prestamista = await prisma.user.findUnique({ where: { id: user.prestamistaId } });
      }
      if (prestamista?.suspendido) {
        return res.status(403).json({ error: 'La suscripción de su administrador se encuentra suspendida.' });
      }
    }

    const newAccessToken = jwt.sign(
      {
        id: user.id,
        email: user.email,
        nombre: user.nombre,
        rol: user.rol,
        prestamistaId: user.prestamistaId
      },
      JWT_SECRET,
      { expiresIn: ACCESS_TOKEN_EXPIRY as any }
    );

    const newRefreshRaw = crypto.randomBytes(40).toString('hex');
    const newRefreshHash = hashToken(newRefreshRaw);
    const newExpiresAt = new Date(Date.now() + REFRESH_TOKEN_EXPIRY_DAYS * 24 * 60 * 60 * 1000);

    if (isUsingMemoryStore()) {
      inMemoryStore.refreshTokens.push({
        id: Math.random().toString(),
        token: newRefreshHash,
        userId: user.id,
        expiresAt: newExpiresAt,
        createdAt: new Date()
      });
    } else {
      await prisma.refreshToken.create({
        data: {
          token: newRefreshHash,
          userId: user.id,
          expiresAt: newExpiresAt
        }
      });
    }

    const isProd = env.NODE_ENV === 'production';
    res.cookie('refresh_token', newRefreshRaw, getRefreshCookieOptions(isProd, newExpiresAt));

    const activeSub = user.subscriptions ? user.subscriptions[user.subscriptions.length - 1] : null;

    return res.json({
      token: newAccessToken,
      user,
      subscription: activeSub
    });
  } catch (err: any) { next(err); }
}

export async function logout(req: Request, res: Response, next: NextFunction) {
  const cookies = parseCookies(req);
  const refreshToken = cookies['refresh_token'] || (typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined);

  if (refreshToken) {
    const incomingHash = hashToken(refreshToken);
    if (isUsingMemoryStore()) {
      inMemoryStore.refreshTokens = inMemoryStore.refreshTokens.filter(t => t.token !== incomingHash);
    } else {
      try {
        await prisma.refreshToken.deleteMany({
          where: { token: incomingHash }
        });
      } catch (err) {
        logger.warn({ err }, 'Failed to revoke refresh token from DB');
      }
    }
  }

  res.clearCookie('refresh_token', getRefreshCookieOptions(env.NODE_ENV === 'production'));

  return res.json({ success: true });
}
