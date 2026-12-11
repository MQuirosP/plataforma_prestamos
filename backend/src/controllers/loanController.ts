import { Response, NextFunction } from 'express';
import { AuthenticatedRequest } from '../middlewares/auth.middleware';
import { prisma, isUsingMemoryStore, inMemoryStore } from '../services/db';
import { PlanManager } from '../services/planManager.js';
import { Role, SubscriptionType, MetodoPago, LoanStatus, FineFrequency, TipoIdentificacion, LoanModalidad, LoanFrecuencia, PaymentTipo } from '@prisma/client';
import { updatePenaltiesForTenant } from '../services/fineService';
import { logger } from '../services/logger';
import { AppError } from '../utils/AppError';
import { sanitizeString, sanitizePhone, validatePositiveNumber, validateIntegerRange } from '../services/validation';
import { logActivity } from '../services/auditLogger';


import { getDueDateList } from '../services/dateUtils';


const round2 = (value: number): number => Math.round((Number(value) || 0) * 100) / 100;

function getDuePeriodsCount(loan: any, today: Date = new Date(), diasMinimos: number = 3, timezone: string = 'America/Costa_Rica'): number {
  const list = getDueDateList(
    loan.fechaInicio,
    loan.diaCobro,
    loan.frecuenciaPago,
    Number(loan.totalAPagar || 0),
    Number(loan.cuotaSemanal || 0),
    diasMinimos,
    timezone,
    loan.modalidad,
    today
  );
  return list.length;
}

// List all loans for the logged-in lender (or cobrador's prestamista)
export async function getLoans(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const userRole = req.user?.rol;
  let prestamistaId = req.user?.id || 'mock-lender-id-123';

  // Si es COBRADOR, usar su prestamistaId para ver los préstamos de su jefe
  if (userRole === Role.COBRADOR) {
    if (isUsingMemoryStore()) {
      const cobrador = inMemoryStore.users.find(u => u.id === req.user?.id);
      prestamistaId = (cobrador as any)?.prestamistaId || prestamistaId;
    } else {
      const cobrador = await prisma.user.findUnique({
        where: { id: req.user?.id },
        select: { prestamistaId: true }
      });
      prestamistaId = cobrador?.prestamistaId || prestamistaId;
    }
  }

  // Update penalties dynamically before fetching
  await updatePenaltiesForTenant(prestamistaId);

  let isExpired = false;
  let diasMinimos = 3;
  if (isUsingMemoryStore()) {
    const sub = inMemoryStore.subscriptions.find(s => s.userId === prestamistaId);
    isExpired = sub?.tipo === SubscriptionType.EXPIRED;
    const sett = inMemoryStore.settings.find(s => s.userId === prestamistaId);
    if (sett) {
      diasMinimos = sett.diasMinimosPrimerCobro;
    }
  } else {
    try {
      const sub = await prisma.subscription.findFirst({
        where: { userId: prestamistaId },
        orderBy: { createdAt: 'desc' }
      });
      isExpired = sub?.tipo === SubscriptionType.EXPIRED;
      const sett = await prisma.businessSettings.findUnique({ where: { userId: prestamistaId } });
      if (sett) {
        diasMinimos = sett.diasMinimosPrimerCobro;
      }
    } catch {
      isExpired = false;
    }
  }

  if (isExpired) {
    return res.status(403).json({
      error: 'Subscription expired',
      expired: true,
      message: 'Su suscripción ha expirado. Por favor, contacte al administrador.'
    });
  }

  if (isUsingMemoryStore()) {
    const loans = inMemoryStore.loans.filter(l => l.prestamistaId === prestamistaId);
    const loansWithBalance = loans.map(loan => {
      const payments = inMemoryStore.payments
        .filter(p => p.loanId === loan.id)
        .sort((a, b) => new Date(b.fechaPago).getTime() - new Date(a.fechaPago).getTime());
      const isAlquiler = loan.modalidad === 'ALQUILER';
      
      let balancePendiente = 0;
      let cuotaActual = 0;
      let cuotasTotales = 0;
      
      if (isAlquiler) {
        const totalAbonadoCapital = payments.filter(p => p.tipoPago === 'ABONO_CAPITAL').reduce((sum, p) => sum + p.montoAbonado, 0);
        const totalAbonadoRenta = payments.filter(p => p.tipoPago === 'CUOTA_RENTA').reduce((sum, p) => sum + p.montoAbonado, 0);
        balancePendiente = Number(loan.montoOriginal) + Number(loan.multasAcumuladas || 0) - totalAbonadoCapital;
        cuotaActual = Math.floor(totalAbonadoRenta / Number(loan.cuotaSemanal));
        cuotasTotales = getDuePeriodsCount(loan, new Date(), diasMinimos);
      } else {
        const totalAbonado = payments.filter((p: any) => p.tipoPago !== 'CONDONACION_MORA' && p.tipoPago !== 'PAGO_MORA').reduce((sum: number, p: any) => sum + Number(p.montoAbonado), 0);
        balancePendiente = Number(loan.totalAPagar) + Number(loan.multasAcumuladas || 0) - totalAbonado;
        const totalCuotasEstimadas = Math.ceil(Number(loan.totalAPagar) / Number(loan.cuotaSemanal));
        cuotaActual = Math.min(Math.floor(totalAbonado / Number(loan.cuotaSemanal)), totalCuotasEstimadas);
        cuotasTotales = totalCuotasEstimadas;
      }

      const client = inMemoryStore.clients.find(c => c.id === loan.clientId) || null;

      return {
        ...loan,
        client,
        montoOriginal: Number(loan.montoOriginal),
        totalAPagar: Number(loan.totalAPagar),
        cuotaSemanal: Number(loan.cuotaSemanal),
        fineAmount: loan.fineAmount ? Number(loan.fineAmount) : null,
        fineFrequency: loan.fineFrequency,
        graceDays: Number(loan.graceDays),
        multasAcumuladas: Number(loan.multasAcumuladas || 0),
        balancePendiente,
        cuotaActual,
        cuotasTotales,
        clienteNombre: client?.nombre || 'Desconocido',
        clienteTelefono: client?.telefono || '',
        payments
      };
    });
    return res.json(loansWithBalance);
  }

  try {
    const loans = await prisma.loan.findMany({
      where: { prestamistaId },
      include: {
        payments: { orderBy: { fechaPago: 'desc' } },
        client: { include: { documents: true } }
      }
    });

    const loansWithBalance = loans.map(loan => {
      const isAlquiler = loan.modalidad === 'ALQUILER';
      
      let balancePendiente = 0;
      let cuotaActual = 0;
      let cuotasTotales = 0;
      
      if (isAlquiler) {
        const totalAbonadoCapital = loan.payments.filter(p => p.tipoPago === 'ABONO_CAPITAL').reduce((sum, p) => sum + Number(p.montoAbonado), 0);
        const totalAbonadoRenta = loan.payments.filter(p => p.tipoPago === 'CUOTA_RENTA').reduce((sum, p) => sum + Number(p.montoAbonado), 0);
        balancePendiente = Number(loan.montoOriginal) + Number(loan.multasAcumuladas || 0) - totalAbonadoCapital;
        cuotaActual = Math.floor(totalAbonadoRenta / Number(loan.cuotaSemanal));
        cuotasTotales = getDuePeriodsCount(loan, new Date(), diasMinimos);
      } else {
        const totalAbonado = loan.payments.filter(p => p.tipoPago !== 'CONDONACION_MORA' && p.tipoPago !== 'PAGO_MORA').reduce((sum, p) => sum + Number(p.montoAbonado), 0);
        balancePendiente = Number(loan.totalAPagar) + Number(loan.multasAcumuladas || 0) - totalAbonado;
        const totalCuotasEstimadas = Math.ceil(Number(loan.totalAPagar) / Number(loan.cuotaSemanal));
        cuotaActual = Math.min(Math.floor(totalAbonado / Number(loan.cuotaSemanal)), totalCuotasEstimadas);
        cuotasTotales = totalCuotasEstimadas;
      }

      return {
        ...loan,
        montoOriginal: Number(loan.montoOriginal),
        totalAPagar: Number(loan.totalAPagar),
        cuotaSemanal: Number(loan.cuotaSemanal),
        fineAmount: loan.fineAmount ? Number(loan.fineAmount) : null,
        fineFrequency: loan.fineFrequency,
        graceDays: Number(loan.graceDays),
        multasAcumuladas: Number(loan.multasAcumuladas || 0),
        balancePendiente,
        cuotaActual,
        cuotasTotales,
        clienteNombre: (loan as any).client?.nombre || 'Desconocido', // Backward compatibility for UI
        clienteTelefono: (loan as any).client?.telefono || '',
        payments: loan.payments.map(p => ({
          ...p,
          montoAbonado: Number(p.montoAbonado)
        }))
      };
    });

    return res.json(loansWithBalance);
  } catch (err: any) { next(err); }
}

// Create a new loan
export async function createLoan(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const prestamistaId = req.user?.id || 'mock-lender-id-123';
  const userRole = req.user?.rol;

  // COBRADOR no puede crear préstamos
  if (userRole === Role.COBRADOR) {
    return res.status(403).json({ error: 'Los cobradores no pueden crear préstamos.' });
  }

  const {
    clientId, clienteNombre, clienteTelefono, montoOriginal, cuotaSemanal, diaCobro,
    tipoIdentificacion, numeroIdentificacion, porcentaje,
    fineAmount, fineFrequency, graceDays, totalAPagarDirect,
    modalidad, frecuenciaPago
  } = req.body;

  const cleanNombre = clienteNombre ? sanitizeString(clienteNombre, 100) : null;
  const cleanTelefono = clienteTelefono ? sanitizePhone(clienteTelefono) : null;
  const cleanTipoId = (tipoIdentificacion ? sanitizeString(tipoIdentificacion, 50) : 'CEDULA_NACIONAL') as TipoIdentificacion;
  const cleanNumeroId = numeroIdentificacion ? sanitizeString(numeroIdentificacion, 50) : null;

  if (!clientId) {
    if (!cleanNombre) {
      return res.status(400).json({ error: 'Si no selecciona un cliente existente, el nombre del nuevo cliente es obligatorio.' });
    }
    if (!cleanTelefono) {
      return res.status(400).json({ error: 'Si no selecciona un cliente existente, el teléfono es requerido.' });
    }
  }

  const parsedMonto = validatePositiveNumber(montoOriginal);
  const parsedCuota = validatePositiveNumber(cuotaSemanal);
  const parsedDia = validateIntegerRange(diaCobro, 1, 31);

  if (parsedMonto === null) {
    return res.status(400).json({ error: 'El monto original debe ser un número mayor a 0.' });
  }
  if (parsedCuota === null) {
    return res.status(400).json({ error: 'La cuota semanal debe ser un número mayor a 0.' });
  }
  if (parsedDia === null) {
    return res.status(400).json({ error: 'El día de cobro debe ser un número válido entre 1 y 31.' });
  }

  const parsedPorcentaje = porcentaje !== undefined && porcentaje !== null ? validatePositiveNumber(porcentaje, true) : null;
  const parsedFineAmount = fineAmount !== undefined && fineAmount !== null ? validatePositiveNumber(fineAmount, true) : null;
  const parsedGraceDays = (graceDays !== undefined && graceDays !== null) ? (validateIntegerRange(graceDays, 0, 365) ?? 0) : 0;
  const parsedTotalAPagarDirect = totalAPagarDirect !== undefined && totalAPagarDirect !== null ? validatePositiveNumber(totalAPagarDirect) : null;

  if (porcentaje !== undefined && porcentaje !== null && parsedPorcentaje === null) {
    return res.status(400).json({ error: 'El porcentaje de interés debe ser un número positivo.' });
  }
  if (fineAmount !== undefined && fineAmount !== null && parsedFineAmount === null) {
    return res.status(400).json({ error: 'El monto de la multa debe ser un número positivo.' });
  }
  if (graceDays !== undefined && graceDays !== null && parsedGraceDays === null) {
    return res.status(400).json({ error: 'Los días de gracia deben ser un número entero positivo.' });
  }
  if (totalAPagarDirect !== undefined && totalAPagarDirect !== null && parsedTotalAPagarDirect === null) {
    return res.status(400).json({ error: 'El monto total a pagar debe ser un número positivo.' });
  }

  // Obtener la modalidad predeterminada de la configuración del prestamista
  let defaultModalidad: 'TRADICIONAL' | 'ALQUILER' = 'TRADICIONAL';
  if (isUsingMemoryStore()) {
    const sett = inMemoryStore.settings.find(s => s.userId === prestamistaId);
    if (sett && sett.modalidadPredeterminada) {
      defaultModalidad = sett.modalidadPredeterminada;
    }
  } else {
    try {
      const sett = await prisma.businessSettings.findUnique({
        where: { userId: prestamistaId },
        select: { modalidadPredeterminada: true }
      });
      if (sett && sett.modalidadPredeterminada) {
        defaultModalidad = sett.modalidadPredeterminada as any;
      }
    } catch {
      defaultModalidad = 'TRADICIONAL';
    }
  }

  const cleanModalidad = (modalidad === 'ALQUILER' || modalidad === 'TRADICIONAL')
    ? (modalidad as LoanModalidad)
    : (defaultModalidad as LoanModalidad);

  const cleanFrecuencia = (frecuenciaPago === 'DIARIO' || frecuenciaPago === 'SEMANAL' || frecuenciaPago === 'QUINCENAL' || frecuenciaPago === 'MENSUAL')
    ? (frecuenciaPago as LoanFrecuencia)
    : ('SEMANAL' as LoanFrecuencia);

  if (parsedFineAmount !== null && parsedFineAmount > 0 && !['DAILY', 'WEEKLY', 'MONTHLY'].includes(String(fineFrequency || ''))) {
    return res.status(400).json({ error: 'Debe seleccionar una frecuencia válida para la multa (Diaria, Semanal o Mensual).' });
  }

  let totalAPagar: number;
  if (cleanModalidad === 'ALQUILER') {
    totalAPagar = parsedMonto;
  } else if (parsedTotalAPagarDirect !== null) {
    if (parsedTotalAPagarDirect < parsedMonto) {
      return res.status(400).json({ error: 'El monto total a pagar no puede ser menor al monto original prestado.' });
    }
    totalAPagar = parsedTotalAPagarDirect;
  } else {
    let gananciaPorcentaje = 50;
    if (parsedPorcentaje !== null) {
      gananciaPorcentaje = parsedPorcentaje;
    } else {
      if (isUsingMemoryStore()) {
        const sett = inMemoryStore.settings.find(s => s.userId === prestamistaId);
        if (sett) gananciaPorcentaje = sett.gananciaPorcentaje;
      } else {
        try {
          const sett = await prisma.businessSettings.findUnique({ where: { userId: prestamistaId } });
          if (sett) gananciaPorcentaje = sett.gananciaPorcentaje;
        } catch {
          gananciaPorcentaje = 50;
        }
      }
    }
    totalAPagar = parsedMonto * (1 + (gananciaPorcentaje / 100));
  }

  let isExpired = false;
  if (isUsingMemoryStore()) {
    const sub = inMemoryStore.subscriptions.find(s => s.userId === prestamistaId);
    isExpired = sub?.tipo === SubscriptionType.EXPIRED;
  } else {
    try {
      const sub = await prisma.subscription.findFirst({
        where: { userId: prestamistaId },
        orderBy: { createdAt: 'desc' }
      });
      isExpired = sub?.tipo === SubscriptionType.EXPIRED;
    } catch {
      isExpired = false;
    }
  }

  if (isExpired) {
    return res.status(403).json({
      error: 'Subscription expired',
      expired: true,
      message: 'Su suscripción ha expirado. Por favor, contacte al administrador.'
    });
  }

  // CHECK PLAN LIMITS
  const prestamistaInfo = isUsingMemoryStore()
    ? inMemoryStore.users.find(u => u.id === prestamistaId)
    : await prisma.user.findUnique({
        where: { id: prestamistaId },
        select: { plan: true }
      });

  if ((prestamistaInfo as any)?.plan && (prestamistaInfo as any).plan !== 'DIAMANTE') {
    const loanCount = isUsingMemoryStore()
      ? inMemoryStore.loans.filter(l => l.prestamistaId === prestamistaId && l.estado === LoanStatus.ACTIVE).length
      : await prisma.loan.count({ where: { prestamistaId, estado: LoanStatus.ACTIVE } });
      
    const planConfig = await PlanManager.getPlanConfig((prestamistaInfo as any).plan as any);

    if (planConfig.maxClientes !== -1 && loanCount >= planConfig.maxClientes) {
      return res.status(403).json({ 
        error: `Límite de plan ${(prestamistaInfo as any).plan} alcanzado (máximo ${planConfig.maxClientes} clientes). Por favor, suba de categoría.` 
      });
    }
  }

  if (isUsingMemoryStore()) {
    let memClient = clientId ? inMemoryStore.clients.find(c => c.id === clientId) : undefined;
    if (!memClient) {
      memClient = {
        id: clientId || `client-mock-${Date.now()}`,
        prestamistaId,
        nombre: cleanNombre || 'Desconocido',
        telefono: cleanTelefono || '',
        tipoIdentificacion: cleanTipoId,
        numeroIdentificacion: cleanNumeroId,
        createdAt: new Date(),
        updatedAt: new Date()
      };
      inMemoryStore.clients.push(memClient);
    }

    const newLoan: any = {
      id: `loan-${Date.now()}`,
      prestamistaId,
      clientId: memClient.id,
      montoOriginal: parsedMonto,
      totalAPagar,
      cuotaSemanal: parsedCuota,
      diaCobro: parsedDia,
      estado: LoanStatus.ACTIVE,
      fechaInicio: new Date(),
      fineAmount: parsedFineAmount,
      fineFrequency: fineFrequency || null,
      graceDays: parsedGraceDays,
      multasAcumuladas: 0,
      modalidad: cleanModalidad,
      frecuenciaPago: cleanFrecuencia
    };
    inMemoryStore.loans.push(newLoan);
    await logActivity(req, 'CREAR_LOAN', `Creó préstamo de ${totalAPagar} para el cliente ${memClient.nombre} (${cleanModalidad})`);
    return res.status(201).json({
      ...newLoan,
      client: memClient,
      clienteNombre: memClient.nombre,
      clienteTelefono: memClient.telefono,
      balancePendiente: totalAPagar,
      cuotaActual: 0,
      cuotasTotales: cleanModalidad === 'ALQUILER' ? 0 : Math.ceil(totalAPagar / parsedCuota),
      payments: []
    });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      let finalClientId = clientId;

      if (!finalClientId) {
        const client = await tx.client.create({
          data: {
            prestamistaId,
            nombre: cleanNombre!,
            telefono: cleanTelefono!,
            tipoIdentificacion: cleanTipoId,
            numeroIdentificacion: cleanNumeroId,
          }
        });
        finalClientId = client.id;
      }

      const loan = await tx.loan.create({
        data: {
          prestamistaId,
          clientId: finalClientId,
          montoOriginal: parsedMonto,
          totalAPagar,
          cuotaSemanal: parsedCuota,
          diaCobro: parsedDia,
          estado: LoanStatus.ACTIVE,
          fineAmount: parsedFineAmount,
          fineFrequency: fineFrequency || null,
          graceDays: parsedGraceDays,
          multasAcumuladas: 0,
          modalidad: cleanModalidad,
          frecuenciaPago: cleanFrecuencia
        },
        include: { client: true }
      });
      return loan;
    });

    await logActivity(req, 'CREAR_LOAN', `Creó préstamo de ${totalAPagar} para el cliente ${cleanNombre} (${cleanModalidad})`);
    return res.status(201).json({
      ...result,
      montoOriginal: Number(result.montoOriginal),
      totalAPagar: Number(result.totalAPagar),
      cuotaSemanal: Number(result.cuotaSemanal),
      fineAmount: result.fineAmount ? Number(result.fineAmount) : null,
      fineFrequency: result.fineFrequency,
      graceDays: Number(result.graceDays),
      multasAcumuladas: Number(result.multasAcumuladas || 0),
      balancePendiente: Number(result.totalAPagar),
      cuotaActual: 0,
      cuotasTotales: cleanModalidad === 'ALQUILER' ? 0 : Math.ceil(Number(result.totalAPagar) / Number(result.cuotaSemanal)),
      clienteNombre: result.client?.nombre || cleanNombre || 'Desconocido',
      clienteTelefono: result.client?.telefono || cleanTelefono || '',
      payments: []
    });
  } catch (err: any) { next(err); }
}

export async function addPayment(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const { id: loanId } = req.params;
  const { montoAbonado, notas, metodoPago, tipoPago, referenciaPago, comprobanteUrl } = req.body;
  const creadoPorId = req.user?.id;
  const userRole = req.user?.rol;

  const parsedMonto = validatePositiveNumber(montoAbonado);
  if (parsedMonto === null || parsedMonto <= 0) {
    return res.status(400).json({ error: 'Monto abonado debe ser un número válido mayor a 0' });
  }

  const cleanNotas = sanitizeString(notas, 250);
  const cleanReferencia = referenciaPago && String(referenciaPago).trim()
    ? sanitizeString(referenciaPago, 100)
    : null;
  const cleanComprobanteUrl = comprobanteUrl && String(comprobanteUrl).trim()
    ? String(comprobanteUrl).trim()
    : null;

  const metodo: MetodoPago = ([MetodoPago.EFECTIVO, MetodoPago.SINPE, MetodoPago.TRANSFERENCIA].includes(metodoPago as MetodoPago))
    ? metodoPago as MetodoPago
    : MetodoPago.EFECTIVO;
  const numeroRecibo = `REC-${Date.now()}-${Math.floor(100 + Math.random() * 900)}`;

  if (isUsingMemoryStore()) {
    const loan = inMemoryStore.loans.find(l => l.id === loanId);
    if (!loan) {
      return res.status(404).json({ error: 'Préstamo no encontrado' });
    }

    const isAlquiler = loan.modalidad === 'ALQUILER';
    let cleanTipoPago = tipoPago as any;
    if (cleanTipoPago !== 'PAGO_MORA' && cleanTipoPago !== 'CONDONACION_MORA') {
      cleanTipoPago = isAlquiler ? (tipoPago === 'ABONO_CAPITAL' ? 'ABONO_CAPITAL' : 'CUOTA_RENTA') : 'ABONO_CAPITAL';
    }

    const payments = inMemoryStore.payments.filter(p => p.loanId === loanId);
    
    if (cleanTipoPago === 'PAGO_MORA') {
      const balanceMora = round2(Number(loan.multasAcumuladas || 0));
      if (round2(parsedMonto) > balanceMora) {
        return res.status(400).json({ error: `El abono de mora supera el balance pendiente de ${balanceMora}` });
      }
      loan.multasAcumuladas = Math.max(0, round2(balanceMora - parsedMonto));
    } else if (cleanTipoPago === 'CONDONACION_MORA') {
      const balanceMora = round2(Number(loan.multasAcumuladas || 0));
      loan.montoCondonado = round2(Number(loan.montoCondonado || 0) + parsedMonto);
      loan.multasAcumuladas = Math.max(0, round2(balanceMora - parsedMonto));
    } else {
      if (isAlquiler && cleanTipoPago === 'ABONO_CAPITAL') {
        const totalAbonadoCapital = payments.filter(p => p.tipoPago === 'ABONO_CAPITAL').reduce((sum, p) => sum + p.montoAbonado, 0);
        const balanceCapital = round2(Number(loan.montoOriginal) - totalAbonadoCapital);
        if (round2(parsedMonto) > balanceCapital) {
          return res.status(400).json({ error: `El abono a capital supera el balance de capital pendiente de ${balanceCapital}` });
        }
      } else if (!isAlquiler) {
        const totalAbonado = payments.filter((p: any) => p.tipoPago !== 'CONDONACION_MORA' && p.tipoPago !== 'PAGO_MORA').reduce((sum, p: any) => sum + Number(p.montoAbonado), 0);
        const balancePendiente = round2(Number(loan.totalAPagar) + Number(loan.multasAcumuladas || 0) - totalAbonado);
        if (round2(parsedMonto) > balancePendiente) {
          return res.status(400).json({ error: `El abono supera el balance pendiente de ${balancePendiente}` });
        }
      }
    }

    const newPayment = {
      id: `pay-${Date.now()}`,
      loanId,
      montoAbonado: parsedMonto,
      numeroRecibo,
      notes: cleanNotas,
      metodoPago: metodo,
      referenciaPago: cleanReferencia,
      comprobanteUrl: cleanComprobanteUrl,
      creadoPorId: creadoPorId || null,
      tipoPago: cleanTipoPago,
      fechaPago: new Date()
    };
    inMemoryStore.payments.push(newPayment as any);

    // Actualizar CajaCobrador si es COBRADOR (y no es condonacion)
    if (userRole === Role.COBRADOR && creadoPorId && cleanTipoPago !== 'CONDONACION_MORA') {
      let caja = inMemoryStore.cajas.find(c => c.cobradorId === creadoPorId);
      if (!caja) {
        caja = { id: `caja-${Date.now()}`, cobradorId: creadoPorId, saldoEfectivo: 0, saldoSinpe: 0, saldoTransferencia: 0 };
        inMemoryStore.cajas.push(caja);
      }
      if (metodo === MetodoPago.EFECTIVO) caja.saldoEfectivo += parsedMonto;
      else if (metodo === MetodoPago.SINPE) caja.saldoSinpe += parsedMonto;
      else if (metodo === MetodoPago.TRANSFERENCIA) caja.saldoTransferencia += parsedMonto;
    }

    const remainingMultasMem = round2(Number(loan.multasAcumuladas || 0));
    if (isAlquiler) {
      const totalAbonadoCapital = payments.filter(p => p.tipoPago === 'ABONO_CAPITAL').reduce((sum, p) => sum + p.montoAbonado, 0) + (cleanTipoPago === 'ABONO_CAPITAL' ? parsedMonto : 0);
      if (round2(totalAbonadoCapital) >= round2(Number(loan.montoOriginal)) && remainingMultasMem <= 0) {
        loan.estado = LoanStatus.PAID;
      }
    } else {
      const totalAbonado = payments.filter((p: any) => p.tipoPago !== 'CONDONACION_MORA' && p.tipoPago !== 'PAGO_MORA').reduce((sum, p: any) => sum + Number(p.montoAbonado), 0) + (cleanTipoPago !== 'CONDONACION_MORA' && cleanTipoPago !== 'PAGO_MORA' ? parsedMonto : 0);
      if (round2(totalAbonado) >= round2(Number(loan.totalAPagar)) && remainingMultasMem <= 0) {
        loan.estado = LoanStatus.PAID;
      }
    }

    await logActivity(req, 'CREAR_PAGO', `Registró abono de ${parsedMonto} (${cleanTipoPago}) en préstamo del cliente ${(loan as any).client?.nombre || 'Desconocido'}`);
    return res.status(201).json(newPayment);
  }

  try {
    let clientName = '';
    const result = await prisma.$transaction(async (tx) => {
      const loan = await tx.loan.findUnique({
        where: { id: loanId },
        include: { payments: true, client: true }
      });

      if (!loan) throw new AppError(404, 'Préstamo no encontrado');
      clientName = loan.client?.nombre || 'Desconocido';

      const isAlquiler = loan.modalidad === 'ALQUILER';
      let cleanTipoPago = tipoPago as any;
      if (cleanTipoPago !== PaymentTipo.PAGO_MORA && cleanTipoPago !== PaymentTipo.CONDONACION_MORA) {
        cleanTipoPago = isAlquiler ? (tipoPago === 'ABONO_CAPITAL' ? PaymentTipo.ABONO_CAPITAL : PaymentTipo.CUOTA_RENTA) : PaymentTipo.ABONO_CAPITAL;
      }

      let remainingMultas = round2(Number(loan.multasAcumuladas || 0));
      if (cleanTipoPago === PaymentTipo.PAGO_MORA) {
        const balanceMora = remainingMultas;
        if (round2(parsedMonto) > balanceMora) {
          throw new AppError(400, `El abono de mora supera el balance pendiente de ${balanceMora}`);
        }
        remainingMultas = Math.max(0, round2(balanceMora - parsedMonto));
        await tx.loan.update({
          where: { id: loanId },
          data: { multasAcumuladas: remainingMultas }
        });
      } else if (cleanTipoPago === PaymentTipo.CONDONACION_MORA) {
        remainingMultas = Math.max(0, round2(remainingMultas - parsedMonto));
        await tx.loan.update({
          where: { id: loanId },
          data: {
            montoCondonado: { increment: parsedMonto },
            multasAcumuladas: remainingMultas
          }
        });
      } else {
        if (isAlquiler && cleanTipoPago === PaymentTipo.ABONO_CAPITAL) {
          const totalAbonadoCapital = loan.payments.filter(p => p.tipoPago === 'ABONO_CAPITAL').reduce((sum, p) => sum + Number(p.montoAbonado), 0);
          const balanceCapital = round2(Number(loan.montoOriginal) - totalAbonadoCapital);
          if (round2(parsedMonto) > balanceCapital) {
            throw new AppError(400, `El abono a capital supera el balance de capital pendiente de ${balanceCapital}`);
          }
        } else if (!isAlquiler) {
          const totalAbonado = loan.payments.filter(p => p.tipoPago !== 'CONDONACION_MORA' && p.tipoPago !== 'PAGO_MORA').reduce((sum, p) => sum + Number(p.montoAbonado), 0);
          const balancePendiente = round2(Number(loan.totalAPagar) + remainingMultas - totalAbonado);
          if (round2(parsedMonto) > balancePendiente) {
            throw new AppError(400, `El abono supera el balance pendiente de ${balancePendiente}`);
          }
        }
      }

      const payment = await tx.payment.create({
        data: {
          loanId,
          montoAbonado: parsedMonto,
          numeroRecibo,
          notas: cleanNotas,
          metodoPago: metodo,
          referenciaPago: cleanReferencia,
          comprobanteUrl: cleanComprobanteUrl,
          creadoPorId: creadoPorId || null,
          tipoPago: cleanTipoPago
        }
      });

      if (isAlquiler) {
        const totalAbonadoCapital = loan.payments.filter(p => p.tipoPago === 'ABONO_CAPITAL').reduce((sum, p) => sum + Number(p.montoAbonado), 0) + (cleanTipoPago === PaymentTipo.ABONO_CAPITAL ? parsedMonto : 0);
        if (round2(totalAbonadoCapital) >= round2(Number(loan.montoOriginal)) && remainingMultas <= 0) {
          await tx.loan.update({
            where: { id: loanId },
            data: { estado: LoanStatus.PAID }
          });
        }
      } else {
        const totalAbonado = loan.payments.filter(p => p.tipoPago !== 'CONDONACION_MORA' && p.tipoPago !== 'PAGO_MORA').reduce((sum, p) => sum + Number(p.montoAbonado), 0) + (cleanTipoPago !== PaymentTipo.CONDONACION_MORA && cleanTipoPago !== PaymentTipo.PAGO_MORA ? parsedMonto : 0);
        if (round2(totalAbonado) >= round2(Number(loan.totalAPagar)) && remainingMultas <= 0) {
          await tx.loan.update({
            where: { id: loanId },
            data: { estado: LoanStatus.PAID }
          });
        }
      }

      // Actualizar CajaCobrador si quien paga es COBRADOR
      if (userRole === Role.COBRADOR && creadoPorId) {
        const updateField = metodo === MetodoPago.EFECTIVO
          ? { saldoEfectivo: { increment: parsedMonto } }
          : metodo === MetodoPago.SINPE
            ? { saldoSinpe: { increment: parsedMonto } }
            : { saldoTransferencia: { increment: parsedMonto } };

        const existingCaja = await tx.cajaCobrador.findUnique({
          where: { cobradorId: creadoPorId }
        });

        if (existingCaja) {
          await tx.cajaCobrador.update({
            where: { cobradorId: creadoPorId },
            data: updateField
          });
        } else {
          await tx.cajaCobrador.create({
            data: {
              cobradorId: creadoPorId,
              saldoEfectivo: metodo === 'EFECTIVO' ? parsedMonto : 0,
              saldoSinpe: metodo === 'SINPE' ? parsedMonto : 0,
              saldoTransferencia: metodo === 'TRANSFERENCIA' ? parsedMonto : 0
            }
          });
        }
      }

      return payment;
    });

    await logActivity(req, 'CREAR_PAGO', `Registró abono de ${parsedMonto} (${result.tipoPago}) en préstamo del cliente ${clientName}`);
    return res.status(201).json({
      ...result,
      montoAbonado: Number(result.montoAbonado)
    });
  } catch (err: any) { next(err); }
}

// Delete/void a payment (Restricted: COBRADOR cannot do this)
export async function deletePayment(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const { id: loanId, paymentId } = req.params;
  const userRole = req.user?.rol;

  if (userRole === Role.COBRADOR) {
    return res.status(403).json({ error: 'Los cobradores no pueden eliminar pagos.' });
  }

  if (isUsingMemoryStore()) {
    const loan = inMemoryStore.loans.find(l => l.id === loanId);
    if (!loan) {
      return res.status(404).json({ error: 'Préstamo no encontrado' });
    }

    const payIdx = inMemoryStore.payments.findIndex(p => p.id === paymentId && p.loanId === loanId);
    if (payIdx === -1) {
      return res.status(404).json({ error: 'Pago no encontrado' });
    }

    const payment = inMemoryStore.payments[payIdx];
    inMemoryStore.payments.splice(payIdx, 1);

    if (payment.tipoPago === 'PAGO_MORA') {
      loan.multasAcumuladas = round2(Number(loan.multasAcumuladas || 0) + Number(payment.montoAbonado));
    } else if (payment.tipoPago === 'CONDONACION_MORA') {
      loan.montoCondonado = Math.max(0, round2(Number(loan.montoCondonado || 0) - Number(payment.montoAbonado)));
    }

    // Ajustar CajaCobrador si el creador es COBRADOR (sin permitir saldo negativo tras liquidación)
    if (payment.creadoPorId && payment.tipoPago !== 'CONDONACION_MORA') {
      const creator = inMemoryStore.users.find(u => u.id === payment.creadoPorId);
      if (creator && creator.rol === Role.COBRADOR) {
        const caja = inMemoryStore.cajas.find(c => c.cobradorId === payment.creadoPorId);
        if (caja) {
          if (payment.metodoPago === MetodoPago.EFECTIVO) caja.saldoEfectivo = Math.max(0, round2(caja.saldoEfectivo - payment.montoAbonado));
          else if (payment.metodoPago === MetodoPago.SINPE) caja.saldoSinpe = Math.max(0, round2(caja.saldoSinpe - payment.montoAbonado));
          else if (payment.metodoPago === MetodoPago.TRANSFERENCIA) caja.saldoTransferencia = Math.max(0, round2(caja.saldoTransferencia - payment.montoAbonado));
        }
      }
    }

    // Asegurar que el préstamo vuelve a estar activo al remover el abono
    loan.estado = LoanStatus.ACTIVE;
    await updatePenaltiesForTenant(loan.prestamistaId);

    return res.json({ success: true, message: 'Pago eliminado correctamente' });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const payment = await tx.payment.findUnique({
        where: { id: paymentId },
        include: { loan: true }
      });

      if (!payment || payment.loanId !== loanId) {
        throw new AppError(404, 'Pago no encontrado');
      }

      await tx.payment.delete({
        where: { id: paymentId }
      });

      const loanUpdateData: any = { estado: LoanStatus.ACTIVE };
      if (payment.tipoPago === PaymentTipo.PAGO_MORA) {
        loanUpdateData.multasAcumuladas = { increment: payment.montoAbonado };
      } else if (payment.tipoPago === PaymentTipo.CONDONACION_MORA) {
        loanUpdateData.montoCondonado = Math.max(
          0,
          round2(Number(payment.loan.montoCondonado || 0) - Number(payment.montoAbonado))
        );
      }

      // Poner el préstamo en ACTIVE y actualizar multas/condonación
      await tx.loan.update({
        where: { id: loanId },
        data: loanUpdateData
      });

      // Si fue creado por un cobrador, restar de su CajaCobrador sin bajar de 0
      if (payment.creadoPorId && payment.tipoPago !== PaymentTipo.CONDONACION_MORA) {
        const creator = await tx.user.findUnique({
          where: { id: payment.creadoPorId },
          select: { rol: true }
        });

        if (creator && creator.rol === Role.COBRADOR) {
          const amount = Number(payment.montoAbonado);
          const caja = await tx.cajaCobrador.findUnique({
            where: { cobradorId: payment.creadoPorId }
          });

          if (caja) {
            const updateField = payment.metodoPago === MetodoPago.EFECTIVO
              ? { saldoEfectivo: Math.max(0, round2(Number(caja.saldoEfectivo) - amount)) }
              : payment.metodoPago === MetodoPago.SINPE
                ? { saldoSinpe: Math.max(0, round2(Number(caja.saldoSinpe) - amount)) }
                : { saldoTransferencia: Math.max(0, round2(Number(caja.saldoTransferencia) - amount)) };

            await tx.cajaCobrador.update({
              where: { cobradorId: payment.creadoPorId },
              data: updateField
            });
          }
        }
      }

      return payment;
    });

    await updatePenaltiesForTenant(result.loan.prestamistaId);

    return res.json({ success: true, message: 'Pago eliminado correctamente', payment: result });
  } catch (err: any) { next(err); }
}

// Update/Edit a loan (Restricted: ONLY Admin in Impersonation Mode can edit loans)
export async function updateLoan(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const { id } = req.params;
  const prestamistaId = req.user?.id || 'mock-lender-id-123';
  const userRole = req.user?.rol;
  const isImpersonating = req.user?.isImpersonating;

  if (!isImpersonating) {
    return res.status(403).json({ error: 'La edición de préstamos es una función exclusiva del Administrador mediante impersonación.' });
  }

  if (userRole === Role.COBRADOR) {
    return res.status(403).json({ error: 'Los cobradores no pueden editar préstamos.' });
  }


  const {
    clientId,
    clienteNombre, clienteTelefono, tipoIdentificacion, numeroIdentificacion,
    montoOriginal, cuotaSemanal, diaCobro, fineAmount, fineFrequency, graceDays,
    totalAPagarDirect, porcentaje, hasFine
  } = req.body;

  const parsedMonto = montoOriginal !== undefined ? validatePositiveNumber(montoOriginal) : undefined;
  const parsedCuota = cuotaSemanal !== undefined ? validatePositiveNumber(cuotaSemanal) : undefined;
  const parsedDia = diaCobro !== undefined ? validateIntegerRange(diaCobro, 1, 31) : undefined;

  if (montoOriginal !== undefined && parsedMonto === null) {
    return res.status(400).json({ error: 'El monto original debe ser un número mayor a 0.' });
  }
  if (cuotaSemanal !== undefined && parsedCuota === null) {
    return res.status(400).json({ error: 'La cuota pactada debe ser un número mayor a 0.' });
  }
  if (diaCobro !== undefined && parsedDia === null) {
    return res.status(400).json({ error: 'El día de cobro debe ser un número válido entre 1 y 31.' });
  }

  const parsedFineAmount = fineAmount !== undefined && fineAmount !== null ? validatePositiveNumber(fineAmount, true) : undefined;
  const parsedGraceDays = graceDays !== undefined && graceDays !== null ? validateIntegerRange(graceDays, 0, 365) : undefined;
  const parsedTotalAPagarDirect = totalAPagarDirect !== undefined && totalAPagarDirect !== null ? validatePositiveNumber(totalAPagarDirect) : undefined;
  const parsedPorcentaje = porcentaje !== undefined && porcentaje !== null ? validatePositiveNumber(porcentaje, true) : undefined;

  if (fineAmount !== undefined && fineAmount !== null && parsedFineAmount === null) {
    return res.status(400).json({ error: 'El monto de la multa debe ser un número positivo.' });
  }
  if (graceDays !== undefined && graceDays !== null && parsedGraceDays === null) {
    return res.status(400).json({ error: 'Los días de gracia deben ser un número entero positivo.' });
  }
  if (totalAPagarDirect !== undefined && totalAPagarDirect !== null && parsedTotalAPagarDirect === null) {
    return res.status(400).json({ error: 'El monto total a pagar debe ser un número positivo.' });
  }
  if (porcentaje !== undefined && porcentaje !== null && parsedPorcentaje === null) {
    return res.status(400).json({ error: 'El porcentaje de interés debe ser un número positivo.' });
  }

  if (isUsingMemoryStore()) {
    const loan = inMemoryStore.loans.find(l => l.id === id && l.prestamistaId === prestamistaId);
    if (!loan) {
      return res.status(404).json({ error: 'Préstamo no encontrado' });
    }

    const payments = inMemoryStore.payments.filter(p => p.loanId === id);
    const hasPayments = payments.length > 0;

    // Actualizar datos del cliente en memoria (globalmente)
    loan.clientId = clientId !== undefined ? clientId : loan.clientId;
    if (loan.clientId) {
      const client = inMemoryStore.clients?.find(c => c.id === loan.clientId);
      if (client) {
        if (clienteNombre !== undefined) client.nombre = clienteNombre;
        if (clienteTelefono !== undefined) client.telefono = clienteTelefono;
        if (tipoIdentificacion !== undefined) client.tipoIdentificacion = tipoIdentificacion;
        if (numeroIdentificacion !== undefined) client.numeroIdentificacion = numeroIdentificacion;
      }
    }
    loan.diaCobro = parsedDia !== undefined ? parsedDia! : loan.diaCobro;

    // Actualizar multas
    if (hasFine !== undefined) {
      if (hasFine) {
        loan.fineAmount = parsedFineAmount !== undefined ? parsedFineAmount : loan.fineAmount;
        loan.fineFrequency = fineFrequency || loan.fineFrequency;
        loan.graceDays = (parsedGraceDays !== undefined && parsedGraceDays !== null) ? parsedGraceDays : loan.graceDays;
      } else {
        loan.fineAmount = null;
        loan.fineFrequency = null;
        loan.graceDays = 0;
        loan.multasAcumuladas = 0;
      }
    }

    // Si no tiene abonos, permitir editar montos
    if (!hasPayments) {
      if (parsedMonto !== undefined) {
        loan.montoOriginal = parsedMonto!;
      }
      if (parsedCuota !== undefined) {
        loan.cuotaSemanal = parsedCuota!;
      }
      if (loan.modalidad === 'ALQUILER') {
        loan.totalAPagar = loan.montoOriginal;
      } else {
        if (parsedTotalAPagarDirect !== undefined && parsedTotalAPagarDirect !== null) {
          loan.totalAPagar = parsedTotalAPagarDirect!;
        } else if (parsedPorcentaje !== undefined && parsedPorcentaje !== null && parsedMonto !== undefined) {
          loan.totalAPagar = parsedMonto! * (1 + (parsedPorcentaje! / 100));
        } else if (parsedPorcentaje !== undefined && parsedPorcentaje !== null) {
          loan.totalAPagar = Number(loan.montoOriginal) * (1 + (parsedPorcentaje! / 100));
        } else if (parsedMonto !== undefined) {
          const currentPercentage = ((Number(loan.totalAPagar) / Number(loan.montoOriginal)) - 1) * 100;
          loan.totalAPagar = parsedMonto! * (1 + (currentPercentage / 100));
        }
      }
    }

    await logActivity(req, 'EDITAR_LOAN', `Actualizó préstamo del cliente ${(loan as any).client?.nombre || 'Desconocido'} (ID: ${loan.id})`);
    return res.json({ success: true, loan });
  }

  try {
    const loan = await prisma.loan.findFirst({
      where: { id, prestamistaId },
      include: { payments: true, client: true }
    });

    if (!loan) {
      return res.status(404).json({ error: 'Préstamo no encontrado' });
    }

    const hasPayments = loan.payments.length > 0;

    const dataToUpdate: any = {
      clientId: clientId !== undefined && clientId !== '' ? clientId : loan.clientId,
      diaCobro: parsedDia !== undefined ? parsedDia! : loan.diaCobro,
    };

    if (hasFine !== undefined) {
      if (hasFine) {
        dataToUpdate.fineAmount = parsedFineAmount !== undefined ? parsedFineAmount : loan.fineAmount;
        dataToUpdate.fineFrequency = fineFrequency || loan.fineFrequency;
        dataToUpdate.graceDays = (parsedGraceDays !== undefined && parsedGraceDays !== null) ? parsedGraceDays : loan.graceDays;
      } else {
        dataToUpdate.fineAmount = null;
        dataToUpdate.fineFrequency = null;
        dataToUpdate.graceDays = 0;
        dataToUpdate.multasAcumuladas = 0;
      }
    }

    if (!hasPayments) {
      if (parsedMonto !== undefined) {
        dataToUpdate.montoOriginal = parsedMonto!;
      }
      if (parsedCuota !== undefined) {
        dataToUpdate.cuotaSemanal = parsedCuota!;
      }
      if (loan.modalidad === 'ALQUILER') {
        dataToUpdate.totalAPagar = parsedMonto !== undefined ? parsedMonto : loan.montoOriginal;
      } else {
        if (parsedTotalAPagarDirect !== undefined && parsedTotalAPagarDirect !== null) {
          dataToUpdate.totalAPagar = parsedTotalAPagarDirect!;
        } else if (parsedPorcentaje !== undefined && parsedPorcentaje !== null && parsedMonto !== undefined) {
          dataToUpdate.totalAPagar = parsedMonto! * (1 + (parsedPorcentaje! / 100));
        } else if (parsedPorcentaje !== undefined && parsedPorcentaje !== null) {
          dataToUpdate.totalAPagar = Number(loan.montoOriginal) * (1 + (parsedPorcentaje! / 100));
        } else if (parsedMonto !== undefined) {
          const currentPercentage = ((Number(loan.totalAPagar) / Number(loan.montoOriginal)) - 1) * 100;
          dataToUpdate.totalAPagar = parsedMonto! * (1 + (currentPercentage / 100));
        }
      }
    }

    const updatedLoan = await prisma.$transaction(async (tx) => {
      if (loan.clientId && (clienteNombre !== undefined || clienteTelefono !== undefined || tipoIdentificacion !== undefined || numeroIdentificacion !== undefined)) {
        await tx.client.update({
          where: { id: loan.clientId },
          data: {
            nombre: clienteNombre !== undefined ? clienteNombre : undefined,
            telefono: clienteTelefono !== undefined ? clienteTelefono : undefined,
            tipoIdentificacion: tipoIdentificacion !== undefined ? tipoIdentificacion : undefined,
            numeroIdentificacion: numeroIdentificacion !== undefined ? numeroIdentificacion : undefined
          }
        });
      }

      return tx.loan.update({
        where: { id },
        data: dataToUpdate,
        include: { client: true }
      });
    });

    await logActivity(req, 'EDITAR_LOAN', `Actualizó préstamo del cliente ${updatedLoan.client?.nombre || 'Desconocido'} (ID: ${updatedLoan.id})`);
    return res.json({ success: true, loan: updatedLoan });
  } catch (err: any) { next(err); }
}

// Delete/Void an entire loan (Restricted: COBRADOR cannot do this)
export async function deleteLoan(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const { id } = req.params;
  const prestamistaId = req.user?.id || 'mock-lender-id-123';
  const userRole = req.user?.rol;

  if (userRole === Role.COBRADOR) {
    return res.status(403).json({ error: 'Los cobradores no pueden eliminar préstamos.' });
  }

  if (isUsingMemoryStore()) {
    const loanIdx = inMemoryStore.loans.findIndex(l => l.id === id && l.prestamistaId === prestamistaId);
    if (loanIdx === -1) {
      return res.status(404).json({ error: 'Préstamo no encontrado' });
    }
    const deletedLoan = inMemoryStore.loans[loanIdx];
    // Delete associated payments
    inMemoryStore.payments = inMemoryStore.payments.filter(p => p.loanId !== id);
    // Delete loan
    inMemoryStore.loans.splice(loanIdx, 1);
    await logActivity(req, 'ELIMINAR_LOAN', `Eliminó préstamo del cliente ${(deletedLoan as any).client?.nombre || 'Desconocido'} (ID: ${deletedLoan.id})`);
    return res.json({ success: true, message: 'Préstamo eliminado correctamente en memoria' });
  }

  try {
    const result = await prisma.$transaction(async (tx) => {
      const loan = await tx.loan.findFirst({
        where: { id, prestamistaId },
        include: { payments: true, client: true }
      });

      if (!loan) {
        throw new AppError(404, 'Préstamo no encontrado');
      }

      // Restar los abonos de este préstamo de la caja de sus respectivos cobradores
      for (const payment of loan.payments) {
        if (payment.creadoPorId) {
          const creator = await tx.user.findUnique({
            where: { id: payment.creadoPorId },
            select: { rol: true }
          });

          if (creator && creator.rol === Role.COBRADOR) {
            const amount = Number(payment.montoAbonado);
            const updateField = payment.metodoPago === MetodoPago.EFECTIVO
              ? { saldoEfectivo: { decrement: amount } }
              : payment.metodoPago === MetodoPago.SINPE
                ? { saldoSinpe: { decrement: amount } }
                : { saldoTransferencia: { decrement: amount } };

            const caja = await tx.cajaCobrador.findUnique({
              where: { cobradorId: payment.creadoPorId }
            });

            if (caja) {
              await tx.cajaCobrador.update({
                where: { cobradorId: payment.creadoPorId },
                data: updateField
              });
            }
          }
        }
      }

      // Delete loan
      await tx.loan.delete({
        where: { id }
      });

      return loan;
    });

    await logActivity(req, 'ELIMINAR_LOAN', `Eliminó préstamo del cliente ${result.client?.nombre || 'Desconocido'} (ID: ${result.id})`);
    return res.json({ success: true, message: 'Préstamo y abonos eliminados correctamente', loan: result });
  } catch (err: any) { next(err); }
}

// Condonar mora acumulada de un préstamo (Restringido estrictamente a PRESTAMISTA o Admin)
export async function condonarMora(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const { id } = req.params;
  const prestamistaId = req.user?.id || 'mock-lender-id-123';
  const userRole = req.user?.rol;

  if (userRole === Role.COBRADOR) {
    return res.status(403).json({ error: 'Los cobradores no tienen permisos para condonar mora.' });
  }

  const { montoCondonado, motivo } = req.body;
  const parsedMonto = validatePositiveNumber(montoCondonado, true);

  if (parsedMonto === null || parsedMonto <= 0) {
    return res.status(400).json({ error: 'El monto a condonar debe ser un número válido mayor a 0.' });
  }

  const cleanMotivo = motivo && motivo.trim() ? sanitizeString(motivo, 250) : 'Exoneración de mora otorgada por el prestamista';
  const condRecibo = 'COND-' + Math.floor(100000 + Math.random() * 900000);

  if (isUsingMemoryStore()) {
    const loan = inMemoryStore.loans.find(l => l.id === id && l.prestamistaId === prestamistaId);
    if (!loan) {
      return res.status(404).json({ error: 'Préstamo no encontrado' });
    }
    const currentCondonado = Number(loan.montoCondonado || 0);
    const newCondonado = round2(currentCondonado + parsedMonto);
    const currentMultas = Number(loan.multasAcumuladas || 0);
    const newMultas = Math.max(0, round2(currentMultas - parsedMonto));
    loan.montoCondonado = newCondonado;
    loan.multasAcumuladas = newMultas;

    inMemoryStore.payments.push({
      id: Math.random().toString(),
      loanId: id,
      montoAbonado: parsedMonto,
      numeroRecibo: condRecibo,
      notas: cleanMotivo,
      metodoPago: 'EFECTIVO',
      creadoPorId: req.user?.id,
      tipoPago: 'CONDONACION_MORA',
      fechaPago: new Date()
    });

    if (newMultas <= 0) {
      const loanPayments = inMemoryStore.payments.filter(p => p.loanId === id);
      if (loan.modalidad === 'ALQUILER') {
        const totalCap = loanPayments.filter(p => p.tipoPago === 'ABONO_CAPITAL').reduce((s, p) => s + Number(p.montoAbonado), 0);
        if (round2(totalCap) >= round2(Number(loan.montoOriginal))) loan.estado = LoanStatus.PAID;
      } else {
        const totalAb = loanPayments.filter(p => p.tipoPago !== 'CONDONACION_MORA' && p.tipoPago !== 'PAGO_MORA').reduce((s, p) => s + Number(p.montoAbonado), 0);
        if (round2(totalAb) >= round2(Number(loan.totalAPagar))) loan.estado = LoanStatus.PAID;
      }
    }

    await logActivity(req, 'CONDONAR_MORA', `Condonó ₡${parsedMonto} de mora al cliente ${(loan as any).client?.nombre || 'Desconocido'}. Motivo: ${cleanMotivo}`);
    return res.json({ success: true, message: `Se condonaron ₡${parsedMonto} de mora correctamente`, loan });
  }

  try {
    const loan = await prisma.loan.findFirst({
      where: { id, prestamistaId },
      include: { payments: true }
    });

    if (!loan) {
      return res.status(404).json({ error: 'Préstamo no encontrado' });
    }

    const currentCondonado = Number(loan.montoCondonado || 0);
    const newCondonado = round2(currentCondonado + parsedMonto);
    const currentMultas = Number(loan.multasAcumuladas || 0);
    const newMultas = Math.max(0, round2(currentMultas - parsedMonto));

    let shouldMarkPaid = false;
    if (newMultas <= 0) {
      if (loan.modalidad === 'ALQUILER') {
        const totalCap = loan.payments.filter(p => p.tipoPago === 'ABONO_CAPITAL').reduce((s, p) => s + Number(p.montoAbonado), 0);
        shouldMarkPaid = round2(totalCap) >= round2(Number(loan.montoOriginal));
      } else {
        const totalAb = loan.payments.filter(p => p.tipoPago !== 'CONDONACION_MORA' && p.tipoPago !== 'PAGO_MORA').reduce((s, p) => s + Number(p.montoAbonado), 0);
        shouldMarkPaid = round2(totalAb) >= round2(Number(loan.totalAPagar));
      }
    }

    await prisma.payment.create({
      data: {
        loanId: id,
        montoAbonado: parsedMonto,
        numeroRecibo: condRecibo,
        notas: cleanMotivo,
        tipoPago: 'CONDONACION_MORA' as any,
        creadoPorId: req.user?.id
      }
    });

    const updatedLoan = await prisma.loan.update({
      where: { id },
      data: {
        montoCondonado: newCondonado,
        multasAcumuladas: newMultas,
        ...(shouldMarkPaid ? { estado: LoanStatus.PAID } : {})
      },
      include: {
        payments: true
      }
    });

    await logActivity(req, 'CONDONAR_MORA', `Condonó ₡${parsedMonto} de mora al cliente ${(loan as any).client?.nombre || 'Desconocido'}. Motivo: ${cleanMotivo}`);
    return res.json({ success: true, message: `Se condonaron ₡${parsedMonto} de mora correctamente`, loan: updatedLoan });

  } catch (err: any) { next(err); }
}

// Reversar / Anular Condonación de Mora
export async function reversarCondonacion(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const prestamistaId = req.user?.id || 'mock-lender-id-123';
  const userRole = req.user?.rol;
  const { id } = req.params;
  const { paymentId } = req.body;

  if (userRole === Role.COBRADOR) {
    return res.status(403).json({ error: 'Los cobradores no pueden reversar condonaciones de mora.' });
  }

  if (isUsingMemoryStore()) {
    const loan = inMemoryStore.loans.find(l => l.id === id && l.prestamistaId === prestamistaId);
    if (!loan) return res.status(404).json({ error: 'Préstamo no encontrado' });

    let condPayments = inMemoryStore.payments.filter(p => p.loanId === id && p.tipoPago === 'CONDONACION_MORA');
    if (paymentId) {
      condPayments = condPayments.filter(p => p.id === paymentId);
    }
    const totalReversado = condPayments.reduce((sum, p) => sum + Number(p.montoAbonado), 0);

    inMemoryStore.payments = inMemoryStore.payments.filter(p => !(p.loanId === id && p.tipoPago === 'CONDONACION_MORA' && (!paymentId || p.id === paymentId)));

    const currentCondonado = Number(loan.montoCondonado || 0);
    loan.montoCondonado = paymentId && totalReversado > 0 ? Math.max(0, currentCondonado - totalReversado) : 0;

    await updatePenaltiesForTenant(prestamistaId);
    await logActivity(req, 'REVERSAR_CONDONACION', `Reversó condonación de mora al cliente ${(loan as any).client?.nombre || 'Desconocido'}`);
    return res.json({ success: true, message: 'Condonación de mora reversada correctamente', loan });
  }

  try {
    const loan = await prisma.loan.findFirst({
      where: { id, prestamistaId }
    });

    if (!loan) return res.status(404).json({ error: 'Préstamo no encontrado' });

    let condPayments = await prisma.payment.findMany({
      where: {
        loanId: id,
        tipoPago: 'CONDONACION_MORA' as any,
        ...(paymentId ? { id: paymentId } : {})
      }
    });

    const totalReversado = condPayments.reduce((sum, p) => sum + Number(p.montoAbonado), 0);

    if (condPayments.length > 0) {
      await prisma.payment.deleteMany({
        where: {
          id: { in: condPayments.map(p => p.id) }
        }
      });
    }

    const currentCondonado = Number(loan.montoCondonado || 0);
    const newCondonado = paymentId && totalReversado > 0 ? Math.max(0, currentCondonado - totalReversado) : 0;

    await prisma.loan.update({
      where: { id },
      data: { montoCondonado: newCondonado }
    });

    await updatePenaltiesForTenant(prestamistaId);

    const updatedLoan = await prisma.loan.findUnique({
      where: { id },
      include: { payments: true }
    });

    await logActivity(req, 'REVERSAR_CONDONACION', `Reversó condonación de mora al cliente ${(loan as any).client?.nombre || 'Desconocido'}`);
    return res.json({ success: true, message: 'Condonación de mora reversada correctamente', loan: updatedLoan });

  } catch (err: any) { next(err); }
}

