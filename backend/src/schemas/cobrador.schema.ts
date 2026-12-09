import { z } from 'zod';

export const procesarLiquidacionSchema = z.object({
  cobradorId: z.string().trim().min(1, 'El cobradorId es obligatorio'),
  notas: z.string().trim().max(500).nullish(),
});

export const cobradorParamsSchema = z.object({
  id: z.string().trim().min(1, 'El id del cobrador es obligatorio'),
});

export const updateCobradorSchema = z.object({
  nombre: z.string().trim().min(2, 'El nombre es obligatorio (mínimo 2 caracteres)').max(100),
  telefono: z.string().trim().min(8, 'El teléfono debe tener al menos 8 dígitos').max(30),
  password: z.string().trim().min(6, 'La contraseña debe tener al menos 6 caracteres').optional().or(z.literal('')),
});
