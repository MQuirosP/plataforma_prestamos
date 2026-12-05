import { z } from 'zod';

export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username y contraseña son obligatorios'),
  password: z.string().min(1, 'Username y contraseña son obligatorios'),
});

export const changePasswordSchema = z.object({
  oldPassword: z.string().min(1, 'La contraseña actual es obligatoria'),
  newPassword: z.string().min(6, 'La nueva contraseña debe tener al menos 6 caracteres'),
});
