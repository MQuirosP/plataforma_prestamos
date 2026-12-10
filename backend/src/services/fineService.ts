import { prisma, isUsingMemoryStore, inMemoryStore } from './db';
import { Loan, LoanStatus, FineFrequency } from '@prisma/client';
import { getDaysDiffInTimezone, getDateStringInTimezone, getWeekdayInTimezone, getDueDateList } from './dateUtils';


export async function updatePenaltiesForTenant(prestamistaId: string) {
  const today = new Date();

  let diasMinimosPrimerCobro = 3;
  let timezone = 'America/Costa_Rica';

  if (isUsingMemoryStore()) {
    const settings = inMemoryStore.settings.find(s => s.userId === prestamistaId);
    if (settings) {
      diasMinimosPrimerCobro = settings.diasMinimosPrimerCobro;
      timezone = settings.timezone || timezone;
    }
  } else {
    try {
      const settings = await prisma.businessSettings.findUnique({
        where: { userId: prestamistaId }
      });
      if (settings) {
        diasMinimosPrimerCobro = settings.diasMinimosPrimerCobro;
        timezone = settings.timezone || timezone;
      }
    } catch (err) {
      // Keep defaults
    }
  }

  if (isUsingMemoryStore()) {
    const activeLoans = inMemoryStore.loans.filter(
      l => l.prestamistaId === prestamistaId && l.estado === LoanStatus.ACTIVE
    );

    for (const loan of activeLoans) {
      calculateAndSetPenalties(loan, today, diasMinimosPrimerCobro, timezone);
    }
    return;
  }


  try {
    const activeLoans = await prisma.loan.findMany({
      where: {
        prestamistaId,
        estado: LoanStatus.ACTIVE
      },
      include: {
        payments: true
      }
    });

    for (const loan of activeLoans) {
      const originalMultas = Number(loan.multasAcumuladas || 0);
      const { multasAcumuladas } = calculateAndSetPenalties(loan, today, diasMinimosPrimerCobro, timezone);
      if (originalMultas !== multasAcumuladas) {
        await prisma.loan.update({
          where: { id: loan.id },
          data: { multasAcumuladas }
        });
      }
    }
  } catch (err) {
    console.error('Error updating penalties:', err);
  }
}

export function calculateAndSetPenalties(loan: any, today: Date, diasMinimosPrimerCobro: number = 3, timezone: string = 'America/Costa_Rica') {

  if (!loan.fineAmount || !loan.fineFrequency || Number(loan.fineAmount) <= 0) {
    return { multasAcumuladas: Number(loan.multasAcumuladas || 0) };
  }

  const todayStr = getDateStringInTimezone(today, timezone);
  const cuotaAmount = Number(loan.cuotaSemanal);
  const fine = Number(loan.fineAmount);
  const graceDays = Number(loan.graceDays || 0);
  const payments = loan.payments || [];
  const isAlquiler = loan.modalidad === 'ALQUILER';

  // Generate due dates since startStr up to todayStr
  const dueDates = getDueDateList(
    loan.fechaInicio,
    loan.diaCobro,
    loan.frecuenciaPago,
    Number(loan.totalAPagar),
    cuotaAmount,
    diasMinimosPrimerCobro,
    timezone,
    loan.modalidad,
    today
  );

  if (dueDates.length === 0) {
    loan.multasAcumuladas = 0;
    return { multasAcumuladas: 0 };
  }

  // Group payments chronologically by local date (YYYY-MM-DD)
  const principalByDate = new Map<string, number>();
  const moraPaidByDate = new Map<string, number>();
  const condonacionByDate = new Map<string, number>();
  let totalCondonacionPayments = 0;

  for (const p of payments) {
    const amt = Number(p.montoAbonado || 0);
    if (amt <= 0) continue;
    const pDate = p.fechaPago ? getDateStringInTimezone(p.fechaPago, timezone) : todayStr;
    if (pDate > todayStr) continue;

    if (p.tipoPago === 'PAGO_MORA') {
      moraPaidByDate.set(pDate, (moraPaidByDate.get(pDate) || 0) + amt);
    } else if (p.tipoPago === 'CONDONACION_MORA') {
      condonacionByDate.set(pDate, (condonacionByDate.get(pDate) || 0) + amt);
      totalCondonacionPayments += amt;
    } else if (!isAlquiler || p.tipoPago === 'CUOTA_RENTA') {
      principalByDate.set(pDate, (principalByDate.get(pDate) || 0) + amt);
    }
  }

  const firstDueStr = dueDates[0];
  let runningPrincipalPaid = 0;
  for (const [pDate, amt] of principalByDate.entries()) {
    if (pDate < firstDueStr) {
      runningPrincipalPaid += amt;
    }
  }

  // Chronological day-by-day replay from firstDueStr to todayStr
  let moraBalance = 0;
  let dueCount = 0;
  const cursor = new Date(`${firstDueStr}T12:00:00.000Z`);
  const endMs = new Date(`${todayStr}T12:00:00.000Z`).getTime();

  while (cursor.getTime() <= endMs) {
    const dayStr = cursor.toISOString().slice(0, 10);

    while (dueCount < dueDates.length && dueDates[dueCount] <= dayStr) {
      dueCount++;
    }

    if (principalByDate.has(dayStr)) {
      runningPrincipalPaid += principalByDate.get(dayStr)!;
    }

    const coveredInstallments = cuotaAmount > 0 ? Math.floor(runningPrincipalPaid / cuotaAmount) : 0;
    if (coveredInstallments < dueCount) {
      const oldestDueDateStr = dueDates[coveredInstallments];
      const daysLate = getDaysDiffInTimezone(oldestDueDateStr, dayStr, timezone);

      if (daysLate > graceDays) {
        if (loan.fineFrequency === FineFrequency.DAILY) {
          moraBalance += fine;
        } else if (loan.fineFrequency === FineFrequency.WEEKLY) {
          if ((daysLate - graceDays) % 7 === 0) {
            moraBalance += fine;
          }
        } else if (loan.fineFrequency === FineFrequency.MONTHLY) {
          if ((daysLate - graceDays) % 30 === 0) {
            moraBalance += fine;
          }
        }
      }
    }

    const paidMora = moraPaidByDate.get(dayStr) || 0;
    const condoned = condonacionByDate.get(dayStr) || 0;
    if (paidMora > 0 || condoned > 0) {
      moraBalance = Math.max(0, moraBalance - paidMora - condoned);
    }

    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }

  // Support legacy/direct montoCondonado not backed by a CONDONACION_MORA payment
  const extraCondonado = Math.max(0, Number(loan.montoCondonado || 0) - totalCondonacionPayments);
  const finalPenalties = Math.max(0, moraBalance - extraCondonado);
  loan.multasAcumuladas = finalPenalties;
  return { multasAcumuladas: finalPenalties };
}



