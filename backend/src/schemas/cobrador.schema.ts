import { z } from 'zod';

export const procesarLiquidacionSchema = z.object({
  cobradorId: z.string().trim().min(1, 'El cobradorId es obligatorio'),
  notas: z.string().trim().max(500).nullish(),
});
