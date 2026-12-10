import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';
import { prisma, isUsingMemoryStore, inMemoryStore } from '../services/db';
import { Role, LoanStatus, PaymentTipo, MetodoPago } from '@prisma/client';
import { getDateStringInTimezone } from '../services/dateUtils';

/**
 * GET /api/reports/summary?from=YYYY-MM-DD&to=YYYY-MM-DD
 * Retorna el resumen financiero de la cartera y recaudación del período para el Prestamista.
 */
export async function getFinancialSummary(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  if (req.user?.rol !== Role.PRESTAMISTA && req.user?.rol !== Role.ADMIN) {
    return res.status(403).json({ error: 'Acceso denegado. Solo el prestamista puede ver el resumen financiero.' });
  }

  const prestamistaId = req.user.id;
  const fromQuery = req.query.from ? String(req.query.from).slice(0, 10) : '';
  const toQuery = req.query.to ? String(req.query.to).slice(0, 10) : '';

  try {
    let timezone = 'America/Costa_Rica';
    let loans: any[] = [];

    if (isUsingMemoryStore()) {
      const sett = inMemoryStore.settings.find(s => s.userId === prestamistaId);
      if (sett?.timezone) timezone = sett.timezone;
      loans = inMemoryStore.loans
        .filter(l => l.prestamistaId === prestamistaId)
        .map(l => ({
          ...l,
          payments: inMemoryStore.payments.filter(p => p.loanId === l.id),
        }));
    } else {
      const sett = await prisma.businessSettings.findUnique({ where: { userId: prestamistaId } });
      if (sett?.timezone) timezone = sett.timezone;
      loans = await prisma.loan.findMany({
        where: { prestamistaId },
        include: { payments: true },
      });
    }

    const todayStr = getDateStringInTimezone(new Date(), timezone);
    const fromStr = fromQuery || todayStr;
    const toStr = toQuery || todayStr;

    let activeLoansCount = 0;
    let paidLoansCount = 0;
    let capitalTotalColocado = 0;
    let capitalPendiente = 0;
    let interesPendiente = 0;
    let morasPendientes = 0;
    let interesCobrado = 0;
    let morasCobradas = 0;
    let interesProyectado = 0;

    const collections = {
      from: fromStr,
      to: toStr,
      total: 0,
      count: 0,
      byMethod: {
        EFECTIVO: 0,
        SINPE: 0,
        TRANSFERENCIA: 0,
      },
      byType: {
        ABONO_CAPITAL: 0,
        CUOTA_RENTA: 0,
        PAGO_MORA: 0,
      },
    };

    for (const loan of loans) {
      const isPaid = loan.estado === LoanStatus.PAID;
      if (isPaid) paidLoansCount++;
      else activeLoansCount++;

      const montoOriginal = Number(loan.montoOriginal || 0);
      capitalTotalColocado += montoOriginal;
      const totalAPagar = Number(loan.totalAPagar || 0);
      const multas = Number(loan.multasAcumuladas || 0);
      const isAlquiler = loan.modalidad === 'ALQUILER';
      const payments = loan.payments || [];

      let totalCapitalPaid = 0;
      let totalRentaPaid = 0;
      let totalMoraPaid = 0;
      let totalTradicionalPaid = 0;

      for (const p of payments) {
        const amt = Number(p.montoAbonado || 0);
        if (p.tipoPago === PaymentTipo.CONDONACION_MORA) continue;

        if (p.tipoPago === PaymentTipo.PAGO_MORA) {
          totalMoraPaid += amt;
        } else if (isAlquiler && p.tipoPago === PaymentTipo.CUOTA_RENTA) {
          totalRentaPaid += amt;
        } else if (isAlquiler && p.tipoPago === PaymentTipo.ABONO_CAPITAL) {
          totalCapitalPaid += amt;
        } else {
          totalTradicionalPaid += amt;
        }

        // Acumular recaudación del período [fromStr .. toStr]
        const pDateStr = getDateStringInTimezone(new Date(p.fechaPago), timezone);
        if (pDateStr >= fromStr && pDateStr <= toStr) {
          collections.total += amt;
          collections.count += 1;
          if (p.metodoPago === MetodoPago.SINPE) collections.byMethod.SINPE += amt;
          else if (p.metodoPago === MetodoPago.TRANSFERENCIA) collections.byMethod.TRANSFERENCIA += amt;
          else collections.byMethod.EFECTIVO += amt;

          if (p.tipoPago === PaymentTipo.PAGO_MORA) collections.byType.PAGO_MORA += amt;
          else if (p.tipoPago === PaymentTipo.CUOTA_RENTA) collections.byType.CUOTA_RENTA += amt;
          else collections.byType.ABONO_CAPITAL += amt;
        }
      }

      if (isAlquiler) {
        if (!isPaid) {
          capitalPendiente += Math.max(0, montoOriginal - totalCapitalPaid);
          morasPendientes += multas;
        }
        interesCobrado += totalRentaPaid;
        morasCobradas += totalMoraPaid;
        interesProyectado += totalRentaPaid;
      } else {
        const interesTotal = Math.max(0, totalAPagar - montoOriginal);
        const interesRatio = totalAPagar > 0 ? interesTotal / totalAPagar : 0;
        const capitalRatio = 1 - interesRatio;

        if (!isPaid) {
          const saldoBasePendiente = Math.max(0, totalAPagar - totalTradicionalPaid);
          capitalPendiente += saldoBasePendiente * capitalRatio;
          interesPendiente += saldoBasePendiente * interesRatio;
          morasPendientes += multas;
        }

        const abonadoEfectivo = Math.min(totalTradicionalPaid, totalAPagar);
        interesCobrado += abonadoEfectivo * interesRatio;
        morasCobradas += totalMoraPaid;
        interesProyectado += interesTotal;
      }
    }

    const gananciaTotalCobrada = interesCobrado + morasCobradas;
    const roiPorcentaje = capitalTotalColocado > 0
      ? Math.round((gananciaTotalCobrada / capitalTotalColocado) * 1000) / 10
      : 0;

    return res.json({
      timezone,
      today: todayStr,
      portfolio: {
        activeLoansCount,
        paidLoansCount,
        capitalTotalColocado: Math.round(capitalTotalColocado),
        roiPorcentaje,
        capitalPendiente: Math.round(capitalPendiente),
        interesPendiente: Math.round(interesPendiente),
        morasPendientes: Math.round(morasPendientes),
        carteraTotalPendiente: Math.round(capitalPendiente + interesPendiente + morasPendientes),
        interesCobrado: Math.round(interesCobrado),
        morasCobradas: Math.round(morasCobradas),
        gananciaTotalCobrada: Math.round(gananciaTotalCobrada),
        interesProyectado: Math.round(interesProyectado),
        utilidadRealizada: Math.round(gananciaTotalCobrada),
        utilidadProyectada: Math.round(interesProyectado),
      },
      collections,
    });
  } catch (err: any) {
    next(err);
  }
}
