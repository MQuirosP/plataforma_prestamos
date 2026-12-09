import { z } from 'zod';

export const tenantParamsSchema = z.object({
  id: z.string().trim().min(1, 'ID de prestamista requerido'),
});

export const updateTenantSchema = z.object({
  nombre: z.string().trim().min(1, 'El nombre es obligatorio').max(100),
  username: z.string().trim().min(3, 'El username debe tener al menos 3 caracteres').max(30),
  email: z.string().trim().email('El formato de correo electrónico no es válido').nullish().or(z.literal('')),
  telefono: z.string().trim().min(8, 'El teléfono debe tener al menos 8 dígitos').max(30),
  password: z.string().min(6, 'La contraseña debe tener al menos 6 caracteres').optional().or(z.literal('')),
});
