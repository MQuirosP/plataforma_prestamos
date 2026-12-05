import { describe, expect, it, vi } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';
import { parseCursorPagination, sliceCursorPage } from '../src/core/pagination';

const lenderUser = {
  id: 'lender_1',
  nombre: 'Prestamista Activo',
  rol: 'PRESTAMISTA',
  suspendido: false,
  isTrial: false,
  fechaPruebaFin: null,
  paymentDate: new Date(),
};

const cobradorUser = {
  id: 'cobrador_1',
  nombre: 'Cobrador Uno',
  rol: 'COBRADOR',
  prestamistaId: 'lender_1',
  suspendido: false,
};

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
      findUnique: vi.fn(async ({ where }: any) => {
        if (where?.id === 'lender_1') return lenderUser;
        if (where?.id === 'cobrador_1') return cobradorUser;
        return null;
      }),
    },
    $disconnect: vi.fn(async () => undefined),
  },
}));

import { createApp } from '../src/server/app';

describe('Loans Validation, RBAC & Pagination', () => {
  const app = createApp();
  const lenderToken = jwt.sign(
    { id: 'lender_1', rol: 'PRESTAMISTA', nombre: 'Prestamista Activo' },
    process.env.JWT_SECRET!,
  );
  const cobradorToken = jwt.sign(
    { id: 'cobrador_1', rol: 'COBRADOR', prestamistaId: 'lender_1', nombre: 'Cobrador Uno' },
    process.env.JWT_SECRET!,
  );

  it('POST /api/loans rejects negative montoOriginal with 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post('/api/loans')
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ clienteNombre: 'Juan Perez', montoOriginal: -100 });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('POST /api/loans blocks COBRADOR with 403 Forbidden', async () => {
    const res = await request(app)
      .post('/api/loans')
      .set('Authorization', `Bearer ${cobradorToken}`)
      .send({ clienteNombre: 'Juan Perez', montoOriginal: 50000 });
    expect(res.status).toBe(403);
    expect(res.body.error).toContain('cobradores');
  });

  it('POST /api/loans/:id/payments rejects montoAbonado <= 0 with 400 VALIDATION_ERROR', async () => {
    const res = await request(app)
      .post('/api/loans/loan_1/payments')
      .set('Authorization', `Bearer ${lenderToken}`)
      .send({ montoAbonado: 0 });
    expect(res.status).toBe(400);
    expect(res.body.code).toBe('VALIDATION_ERROR');
  });

  it('parseCursorPagination and sliceCursorPage work correctly', () => {
    const params = parseCursorPagination({ limit: '2', cursor: 'loan_abc_123' });
    expect(params).toEqual({ limit: 2, cursor: 'loan_abc_123' });

    const page = sliceCursorPage([{ id: '1' }, { id: '2' }, { id: '3' }], 2);
    expect(page).toEqual({
      items: [{ id: '1' }, { id: '2' }],
      nextCursor: '2',
      hasMore: true,
    });
  });
});
