import { describe, expect, it, vi } from 'vitest';
import { FineFrequency } from '@prisma/client';

vi.mock('../src/services/db', () => ({
  isUsingMemoryStore: () => false,
  inMemoryStore: { loans: [], settings: [] },
  prisma: {},
}));

import { calculateAndSetPenalties } from '../src/services/fineService';

describe('FineService Sub-account Accounting (Patito case)', () => {
  const baseLoan = {
    id: 'loan_patito',
    montoOriginal: 100000,
    totalAPagar: 150000,
    cuotaSemanal: 10000,
    diaCobro: 1, // Lunes
    fechaInicio: new Date('2026-08-27T21:42:18.627Z'),
    fineAmount: 5000,
    fineFrequency: FineFrequency.DAILY,
    graceDays: 0,
    montoCondonado: 0,
    multasAcumuladas: 0,
    modalidad: 'TRADICIONAL',
    frecuenciaPago: 'SEMANAL',
  };

  it('excludes PAGO_MORA from installment progress and subtracts paid mora from accrued fines', () => {
    const loanOnDec5 = {
      ...baseLoan,
      payments: [
        {
          id: 'pay_1',
          montoAbonado: 480000,
          tipoPago: 'PAGO_MORA',
          fechaPago: new Date('2026-12-05T21:40:32.308Z'),
        },
      ],
    };

    // On Dec 5 (96 days after Aug 31 -> 96 * 5000 = 480,000), paying 480,000 leaves 0 pending mora
    const dec5 = new Date('2026-12-05T21:45:00.000Z');
    const resDec5 = calculateAndSetPenalties(loanOnDec5, dec5, 3, 'America/Costa_Rica');
    expect(resDec5.multasAcumuladas).toBe(0);

    // On Dec 9 (4 new days overdue -> 100 * 5000 - 480,000 = 20,000), only the 4 new days accrue
    const dec9 = new Date('2026-12-09T16:30:00.000Z');
    const resDec9 = calculateAndSetPenalties(loanOnDec5, dec9, 3, 'America/Costa_Rica');
    expect(resDec9.multasAcumuladas).toBe(20000);
  });

  it('combines montoCondonado and PAGO_MORA without going negative', () => {
    const loan = {
      ...baseLoan,
      montoCondonado: 50000,
      payments: [
        { id: 'pay_1', montoAbonado: 480000, tipoPago: 'PAGO_MORA' },
      ],
    };
    const dec9 = new Date('2026-12-09T16:30:00.000Z');
    const res = calculateAndSetPenalties(loan, dec9, 3, 'America/Costa_Rica');
    expect(res.multasAcumuladas).toBe(0);
  });

  it('continues accruing daily fines after PAGO_MORA + partial installment payments (gota a gota CR)', () => {
    const loan = {
      ...baseLoan,
      payments: [
        // Dec 5: cleared 96 days of accumulated fines
        { id: 'pay_mora_1', montoAbonado: 480000, tipoPago: 'PAGO_MORA', fechaPago: new Date('2026-12-05T21:40:32.308Z') },
        // Dec 9: cleared 4 days of fines (Dec 6-9)
        { id: 'pay_mora_2', montoAbonado: 20000, tipoPago: 'PAGO_MORA', fechaPago: new Date('2026-12-09T18:42:25.443Z') },
        // Dec 9: paid 3 installments (still overdue: oldest unpaid is Sep 21)
        { id: 'pay_cap_1', montoAbonado: 10000, tipoPago: 'ABONO_CAPITAL', fechaPago: new Date('2026-12-09T19:13:58.214Z') },
        { id: 'pay_cap_2', montoAbonado: 20000, tipoPago: 'ABONO_CAPITAL', fechaPago: new Date('2026-12-09T20:00:00.000Z') },
      ],
    };

    // On Dec 10 (1 day after Dec 9), loan is still overdue -> 1 * 5,000 = 5,000 (not 0!)
    const dec10 = new Date('2026-12-10T16:45:00.000Z');
    const resDec10 = calculateAndSetPenalties(loan, dec10, 3, 'America/Costa_Rica');
    expect(resDec10.multasAcumuladas).toBe(5000);

    // On Dec 12 (3 days after Dec 9) -> 3 * 5,000 = 15,000
    const dec12 = new Date('2026-12-12T16:45:00.000Z');
    const resDec12 = calculateAndSetPenalties(loan, dec12, 3, 'America/Costa_Rica');
    expect(resDec12.multasAcumuladas).toBe(15000);
  });
});
