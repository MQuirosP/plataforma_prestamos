import { describe, expect, it, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const mockAdmin = {
  id: 'admin_1',
  nombre: 'Admin Root',
  rol: 'ADMIN',
  suspendido: false,
};

const mockLender = {
  id: 'lender_1',
  nombre: 'Prestamista Uno',
  username: 'lender1',
  email: 'lender1@test.com',
  telefono: '+50688887777',
  rol: 'PRESTAMISTA',
  plan: 'PLATA',
  suspendido: false,
  isTrial: false,
  fechaPruebaFin: null,
  paymentDate: new Date('2030-01-01'),
  password: 'hashed_password',
};

vi.mock('../src/services/db', () => ({
  isUsingMemoryStore: () => false,
  inMemoryStore: { users: [], clients: [], loans: [], payments: [], logs: [], refreshTokens: [], subscriptions: [] },
  checkDatabaseConnection: vi.fn(async () => undefined),
  prisma: {
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where?.id === 'admin_1') return mockAdmin;
        if (where?.id === 'lender_1') return mockLender;
        return null;
      }),
      update: vi.fn(async ({ where, data }: any) => ({
        ...mockLender,
        ...data,
        id: where.id,
        subscriptions: [],
        _count: { loans: 2, cobradores: 1 },
      })),
    },
    logActividadSaaS: {
      create: vi.fn(async () => ({ id: 'log_1' })),
    },
    $disconnect: vi.fn(async () => undefined),
  },
}));

import { createApp } from '../src/server/app';

describe('Admin Tenant Edit (PUT /api/admin/tenants/:id)', () => {
  const app = createApp();
  const adminToken = jwt.sign({ id: 'admin_1', rol: 'ADMIN', nombre: 'Admin Root' }, process.env.JWT_SECRET!);
  const lenderToken = jwt.sign({ id: 'lender_1', rol: 'PRESTAMISTA', nombre: 'Prestamista Uno' }, process.env.JWT_SECRET!);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('rejects non-admin users with 403', async () => {
    const res = await request(app)
      .put('/api/admin/tenants/lender_1')
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ nombre: 'Nuevo', telefono: '+50688889999' });
    expect(res.status).toBe(403);
  });

  it('rejects invalid payload with 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .put('/api/admin/tenants/lender_1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ nombre: '', telefono: '123' });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('updates tenant info (keeping username immutable) and strips password from response', async () => {
    const res = await request(app)
      .put('/api/admin/tenants/lender_1')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({
        nombre: 'Prestamista Actualizado',
        email: 'new@test.com',
        telefono: '+50670001111',
        observaciones: 'Cliente puntual, paga por SINPE',
      });
    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.tenant.nombre).toBe('Prestamista Actualizado');
    expect(res.body.tenant.username).toBe('lender1');
    expect(res.body.tenant.observaciones).toBe('Cliente puntual, paga por SINPE');
    expect(res.body.tenant.password).toBeUndefined();
  });
});
