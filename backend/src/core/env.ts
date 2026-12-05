import 'dotenv/config';
import { z } from 'zod';

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().positive().default(3000),
    LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
    DATABASE_URL: z.string().optional(),
    JWT_SECRET: z.string().default('dev_secret_key_change_me'),
    ALLOWED_ORIGINS: z.string().default('http://localhost:4200'),
    SUPPORT_WHATSAPP_NUMBER: z.string().default('50600000000'),
    DEFAULT_COUNTRY_CODE: z.string().default('+506'),
    DEFAULT_TRIAL_DAYS: z.coerce.number().int().positive().default(14),
    ACCESS_TOKEN_EXPIRY: z.string().default('15m'),
    REFRESH_TOKEN_EXPIRY_DAYS: z.coerce.number().int().positive().default(7),
    RENDER_EXTERNAL_URL: z.string().optional(),
  })
  .superRefine((data, ctx) => {
    if (data.NODE_ENV === 'production') {
      if (!data.DATABASE_URL) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['DATABASE_URL'],
          message: 'DATABASE_URL es obligatoria en producción',
        });
      }
      if (!data.JWT_SECRET || data.JWT_SECRET.includes('change_me') || data.JWT_SECRET.length < 32) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['JWT_SECRET'],
          message: 'JWT_SECRET debe configurarse con al menos 32 caracteres en producción',
        });
      }
    }
  });

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment configuration:', parsed.error.flatten().fieldErrors);
  process.exit(1);
}

export const env = parsed.data;
