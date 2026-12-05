import { z } from 'zod';

export const clientParamsSchema = z.object({
  id: z.string().trim().min(1, 'ID de cliente requerido'),
});

export const clientDocumentParamsSchema = z.object({
  id: z.string().trim().min(1, 'ID de cliente requerido'),
  docId: z.string().trim().min(1, 'ID de documento requerido'),
});

export const createClientSchema = z.object({
  nombre: z.string().trim().min(1, 'El nombre del cliente es obligatorio').max(100),
  telefono: z.string().trim().max(30).nullish(),
  tipoIdentificacion: z.string().trim().max(50).nullish(),
  numeroIdentificacion: z.string().trim().max(50).nullish(),
});

export const updateClientSchema = createClientSchema.partial();

export const addClientDocumentSchema = z.object({
  url: z.string().trim().min(1, 'La URL y el tipo de documento son obligatorios.'),
  tipo: z.string().trim().min(1, 'La URL y el tipo de documento son obligatorios.').max(50),
});
