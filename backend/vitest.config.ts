import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    env: {
      NODE_ENV: 'test',
      JWT_SECRET: 'test-jwt-secret-with-at-least-32-characters',
      ALLOWED_ORIGINS: 'http://localhost:4200',
      SUPPORT_WHATSAPP_NUMBER: '50600000000',
      DEFAULT_COUNTRY_CODE: '+506',
      DEFAULT_TRIAL_DAYS: '14',
      ACCESS_TOKEN_EXPIRY: '15m',
      REFRESH_TOKEN_EXPIRY_DAYS: '7',
    },
  },
});
