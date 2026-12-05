import { describe, expect, it, vi, beforeEach } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';

const passwordHash = bcrypt.hashSync('Secret123!', 10);

const mockUsers: Record<string, any> = {
  lender_1: {
    id: 'lender_1',
    nombre: 'Prestamista Activo',
    username: 'lender1',
    email: 'lender1@test.com',
    password: passwordHash,
    rol: 'PRESTAMISTA',
    suspendido: false,
    isTrial: false,
    fechaPruebaFin: null,
    paymentDate: new Date(),
    subscriptions: [{ id: 'sub_1', tipo: 'ACTIVE', validUntil: new Date('2030-01-01') }],
  },
  lender_suspended: {
    id: 'lender_suspended',
    nombre: 'Prestamista Suspendido',
    username: 'lendersusp',
    email: 'susp@test.com',
    password: passwordHash,
    rol: 'PRESTAMISTA',
    suspendido: true,
    isTrial: false,
    fechaPruebaFin: null,
    paymentDate: null,
  },
  lender_expired: {
    id: 'lender_expired',
    nombre: 'Prestamista Expirado',
    username: 'lenderexp',
    email: 'exp@test.com',
    password: passwordHash,
    rol: 'PRESTAMISTA',
    suspendido: false,
    isTrial: true,
    fechaPruebaFin: new Date('2020-01-01'),
    paymentDate: null,
  },
};

const refreshStore: Array<{ id: string; token: string; userId: string; expiresAt: Date }> = [];

vi.mock('../src/services/db', () => ({
  isUsingMemoryStore: () => false,
  inMemoryStore: {
    users: [],
    clients: [],
    loans: [],
    payments: [],
    logs: [],
    refreshTokens: [],
    subscriptions: [],
  },
  checkDatabaseConnection: vi.fn(async () => undefined),
  prisma: {
    user: {
      findFirst: vi.fn(async ({ where }: any) => {
        const key = where?.OR?.[0]?.username || where?.username;
        return Object.values(mockUsers).find((u) => u.username === key) ?? null;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        if (where?.id) return mockUsers[where.id] ?? null;
        if (where?.username) {
          return Object.values(mockUsers).find((u) => u.username === where.username) ?? null;
        }
        return null;
      }),
    },
    refreshToken: {
      create: vi.fn(async ({ data }: any) => {
        const record = { id: `rt_${refreshStore.length + 1}`, ...data };
        refreshStore.push(record);
        return record;
      }),
      findUnique: vi.fn(async ({ where }: any) => {
        const found = refreshStore.find((t) => t.token === where?.token);
        if (!found) return null;
        return { ...found, user: mockUsers[found.userId] ?? null };
      }),
      delete: vi.fn(async ({ where }: any) => {
        const idx = refreshStore.findIndex((t) => t.id === where?.id);
        if (idx >= 0) refreshStore.splice(idx, 1);
        return { id: where?.id };
      }),
      deleteMany: vi.fn(async ({ where }: any) => {
        for (let i = refreshStore.length - 1; i >= 0; i--) {
          if (refreshStore[i].token === where?.token) refreshStore.splice(i, 1);
        }
        return { count: 1 };
      }),
    },
    loan: {
      findMany: vi.fn(async () => []),
    },
    businessSettings: {
      findUnique: vi.fn(async () => null),
    },
    logActividadSaaS: {
      create: vi.fn(async () => ({ id: 'log_1' })),
    },
    $disconnect: vi.fn(async () => undefined),
  },
}));

import { createApp } from '../src/server/app';

describe('Health, 404, Auth & Kill-Switch', () => {
  const app = createApp();

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('GET /health returns 200 online', async () => {
    const res = await request(app).get('/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('online');
    expect(res.body.service).toBe('loan-saas-backend');
  });

  it('GET /ruta-inexistente returns 404 ROUTE_NOT_FOUND', async () => {
    const res = await request(app).get('/ruta-inexistente');
    expect(res.status).toBe(404);
    expect(res.body.error).toBe('Ruta no encontrada');
    expect(res.body.code).toBe('ROUTE_NOT_FOUND');
  });

  it('POST /api/auth/login rejects empty payload with 400 VALIDATION_ERROR', async () => {
    const res = await request(app).post('/api/auth/login').send({});
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
    expect(typeof res.body.error).toBe('string');
  });

  it('POST /api/auth/login sets HttpOnly refresh_token cookie and rotates on /api/auth/refresh', async () => {
    const loginRes = await request(app)
      .post('/api/auth/login')
      .send({ username: 'lender1', password: 'Secret123!' });
    expect(loginRes.status).toBe(200);
    expect(typeof loginRes.body.token).toBe('string');
    expect(loginRes.body.refreshToken).toBeUndefined();
    expect(loginRes.body.user.username).toBe('lender1');

    const rawSetCookie = loginRes.headers['set-cookie']?.[0];
    expect(rawSetCookie).toContain('refresh_token=');
    expect(rawSetCookie).toContain('HttpOnly');
    const firstCookiePair = rawSetCookie!.split(';')[0];

    const refreshRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [firstCookiePair]);
    expect(refreshRes.status).toBe(200);
    expect(typeof refreshRes.body.token).toBe('string');
    expect(refreshRes.body.refreshToken).toBeUndefined();

    const rotatedCookiePair = refreshRes.headers['set-cookie']?.[0]?.split(';')[0];
    expect(rotatedCookiePair).toBeDefined();
    expect(rotatedCookiePair).not.toBe(firstCookiePair);

    // Reusing rotated cookie must fail with 401
    const reuseRes = await request(app)
      .post('/api/auth/refresh')
      .set('Cookie', [firstCookiePair]);
    expect(reuseRes.status).toBe(401);
  });

  it('GET /api/loans without Authorization returns 401', async () => {
    const res = await request(app).get('/api/loans');
    expect(res.status).toBe(401);
  });

  it('GET /api/loans blocks suspended PRESTAMISTA with 403', async () => {
    const token = jwt.sign(
      { id: 'lender_suspended', rol: 'PRESTAMISTA', nombre: 'Prestamista Suspendido' },
      process.env.JWT_SECRET!,
    );
    const res = await request(app).get('/api/loans').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.error).toContain('suspendida');
  });

  it('GET /api/loans blocks expired trial PRESTAMISTA with 403 TRIAL_EXPIRED', async () => {
    const token = jwt.sign(
      { id: 'lender_expired', rol: 'PRESTAMISTA', nombre: 'Prestamista Expirado' },
      process.env.JWT_SECRET!,
    );
    const res = await request(app).get('/api/loans').set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('TRIAL_EXPIRED');
  });
});
