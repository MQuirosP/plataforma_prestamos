import { z } from 'zod';

export const loanParamsSchema = z.object({
  id: z.string().trim().min(1, 'ID de préstamo requerido'),
});

export const paymentParamsSchema = z.object({
  id: z.string().trim().min(1, 'ID de préstamo requerido'),
  paymentId: z.string().trim().min(1, 'ID de abono requerido'),
});

export const createLoanSchema = z
  .object({
    clientId: z.string().trim().nullish(),
    clienteNombre: z.string().trim().max(100).nullish(),
    clienteTelefono: z.string().trim().max(30).nullish(),
    tipoIdentificacion: z.string().trim().max(50).nullish(),
    numeroIdentificacion: z.string().trim().max(50).nullish(),
    montoOriginal: z.coerce.number().positive('El monto original debe ser mayor a 0'),
    cuotaSemanal: z.coerce.number().positive('La cuota pactada debe ser mayor a 0').nullish(),
    diaCobro: z.coerce.number().int().min(1).max(31).nullish(),
    porcentaje: z.coerce.number().min(0).nullish(),
    fineAmount: z.coerce.number().min(0).nullish(),
    fineFrequency: z.string().nullish(),
    graceDays: z.coerce.number().int().min(0).nullish(),
    totalAPagarDirect: z.coerce.number().positive().nullish(),
    modalidad: z.string().nullish(),
    frecuenciaPago: z.string().nullish(),
  })
  .passthrough();

export const updateLoanSchema = z
  .object({
    clientId: z.string().trim().nullish(),
    clienteNombre: z.string().trim().max(100).nullish(),
    clienteTelefono: z.string().trim().max(30).nullish(),
    tipoIdentificacion: z.string().trim().max(50).nullish(),
    numeroIdentificacion: z.string().trim().max(50).nullish(),
    montoOriginal: z.coerce.number().positive('El monto original debe ser mayor a 0').optional(),
    cuotaSemanal: z.coerce.number().positive('La cuota pactada debe ser mayor a 0').optional(),
    diaCobro: z.coerce.number().int().min(1).max(31).optional(),
    fineAmount: z.coerce.number().min(0).nullish(),
    fineFrequency: z.string().nullish(),
    graceDays: z.coerce.number().int().min(0).nullish(),
    totalAPagarDirect: z.coerce.number().positive().nullish(),
    porcentaje: z.coerce.number().min(0).nullish(),
    hasFine: z.boolean().optional(),
  })
  .passthrough();

export const addPaymentSchema = z.object({
  montoAbonado: z.coerce.number().positive('El monto abonado debe ser mayor a 0'),
  notas: z.string().max(500).nullish(),
  metodoPago: z.string().max(50).nullish(),
  tipoPago: z.string().max(50).nullish(),
  referenciaPago: z.string().trim().max(100).nullish(),
  comprobanteUrl: z.string().trim().url('URL de comprobante inválida').max(500).nullish().or(z.literal('')),
});

export const condonarMoraSchema = z.object({
  montoCondonado: z.coerce.number().positive('El monto condonado debe ser mayor a 0'),
  motivo: z.string().trim().max(500).nullish(),
});

export const reversarCondonacionSchema = z.object({
  paymentId: z.string().trim().min(1, 'El ID de la condonación es obligatorio').nullish().or(z.literal('')),
});
