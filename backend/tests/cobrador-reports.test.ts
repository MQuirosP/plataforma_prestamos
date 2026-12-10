import { describe, expect, it, vi, beforeEach } from 'vitest';
import request from 'supertest';
import jwt from 'jsonwebtoken';

const mockLender1 = {
  id: 'lender_1',
  nombre: 'Prestamista Uno',
  username: 'lender1',
  rol: 'PRESTAMISTA',
  suspendido: false,
  isTrial: false,
  fechaPruebaFin: null,
  paymentDate: new Date('2030-01-01'),
};

const mockLender2 = {
  id: 'lender_2',
  nombre: 'Prestamista Dos',
  username: 'lender2',
  rol: 'PRESTAMISTA',
  suspendido: false,
  isTrial: false,
  fechaPruebaFin: null,
  paymentDate: new Date('2030-01-01'),
};

const mockCobrador1 = {
  id: 'cob_1',
  nombre: 'Cobrador Uno',
  username: 'cob1',
  email: 'cob1@test.com',
  rol: 'COBRADOR',
  prestamistaId: 'lender_1',
  suspendido: false,
};

vi.mock('../src/services/db', () => ({
  isUsingMemoryStore: () => false,
  inMemoryStore: { users: [], clients: [], loans: [], payments: [], logs: [], refreshTokens: [], subscriptions: [], cajas: [], liquidaciones: [] },
  checkDatabaseConnection: vi.fn(async () => undefined),
  prisma: {
    user: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where?.id === 'lender_1') return mockLender1;
        if (where?.id === 'lender_2') return mockLender2;
        if (where?.id === 'cob_1') return mockCobrador1;
        return null;
      }),
    },
    cajaCobrador: {
      findUnique: vi.fn(async ({ where }: any) => {
        if (where?.cobradorId === 'cob_1') {
          return { cobradorId: 'cob_1', saldoEfectivo: 15000, saldoSinpe: 10000, saldoTransferencia: 5000 };
        }
        return null;
      }),
    },
    businessSettings: {
      findUnique: vi.fn(async () => ({ timezone: 'America/Costa_Rica' })),
    },
    loan: {
      findMany: vi.fn(async () => [
        {
          id: 'loan_1',
          prestamistaId: 'lender_1',
          modalidad: 'TRADICIONAL',
          estado: 'ACTIVE',
          montoOriginal: 100000,
          totalAPagar: 150000,
          multasAcumuladas: 5000,
          payments: [
            {
              montoAbonado: 30000,
              tipoPago: 'ABONO_CAPITAL',
              metodoPago: 'SINPE',
              fechaPago: new Date(),
            },
          ],
        },
      ]),
    },
    logActividadSaaS: {
      create: vi.fn(async () => ({ id: 'log_1' })),
    },
    $disconnect: vi.fn(async () => undefined),
  },
}));

import { createApp } from '../src/server/app';

describe('Cobrador Caja Isolation & Financial Reports', () => {
  const app = createApp();
  const lender1Token = jwt.sign({ id: 'lender_1', rol: 'PRESTAMISTA', nombre: 'Prestamista Uno' }, process.env.JWT_SECRET!);
  const lender2Token = jwt.sign({ id: 'lender_2', rol: 'PRESTAMISTA', nombre: 'Prestamista Dos' }, process.env.JWT_SECRET!);
  const cobrador1Token = jwt.sign({ id: 'cob_1', rol: 'COBRADOR', nombre: 'Cobrador Uno', prestamistaId: 'lender_1' }, process.env.JWT_SECRET!);

  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('blocks lender_2 from reading lender_1 cobrador cash (403)', async () => {
    const res = await request(app)
      .get('/api/caja/cob_1')
      .set('Authorization', `Bearer ${lender2Token}`);

    expect(res.status).toBe(403);
  });

  it('allows cobrador_1 to read own cash (200)', async () => {
    const res = await request(app)
      .get('/api/caja/cob_1')
      .set('Authorization', `Bearer ${cobrador1Token}`);

    expect(res.status).toBe(200);
    expect(res.body.total).toBe(30000);
    expect(res.body.caja.saldoSinpe).toBe(10000);
  });

  it('blocks cobrador from accessing GET /api/reports/summary (403)', async () => {
    const res = await request(app)
      .get('/api/reports/summary')
      .set('Authorization', `Bearer ${cobrador1Token}`);

    expect(res.status).toBe(403);
  });

  it('returns financial summary breakdown for lender_1 (200)', async () => {
    const res = await request(app)
      .get('/api/reports/summary')
      .set('Authorization', `Bearer ${lender1Token}`);

    expect(res.status).toBe(200);
    expect(res.body.portfolio.activeLoansCount).toBe(1);
    expect(res.body.portfolio.capitalPendiente).toBe(80000);
    expect(res.body.portfolio.interesPendiente).toBe(40000);
    expect(res.body.portfolio.morasPendientes).toBe(5000);
    expect(res.body.portfolio.interesCobrado).toBe(10000);
    expect(res.body.portfolio.morasCobradas).toBe(0);
    expect(res.body.portfolio.gananciaTotalCobrada).toBe(10000);
    expect(res.body.portfolio.interesProyectado).toBe(50000);
    expect(res.body.portfolio.capitalTotalColocado).toBe(100000);
    expect(res.body.portfolio.roiPorcentaje).toBe(10);
    expect(res.body.portfolio.utilidadRealizada).toBe(10000);
    expect(res.body.collections.total).toBe(30000);
    expect(res.body.collections.byMethod.SINPE).toBe(30000);
  });
});
