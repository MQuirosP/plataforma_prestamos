import { env } from './core/env';
import { checkDatabaseConnection, prisma } from './services/db';
import { logger } from './services/logger';
import { createApp } from './server/app';

const app = createApp();

async function startServer() {
  await checkDatabaseConnection();

  const host = env.RENDER_EXTERNAL_URL || `http://localhost:${env.PORT}`;
  const server = app.listen(env.PORT, '0.0.0.0', () => {
    logger.info('===================================================');
    logger.info(`🚀 CAT-LOAN-SAAS Server running on port ${env.PORT}`);
    logger.info(`👉 API Health Check: ${host}/health`);
    logger.info('===================================================');
  });

  const shutdown = async (signal: string) => {
    logger.info({ signal }, 'Shutting down server');
    server.close(async () => {
      await prisma.$disconnect();
      process.exit(0);
    });
  };

  process.on('SIGINT', () => void shutdown('SIGINT'));
  process.on('SIGTERM', () => void shutdown('SIGTERM'));
}

startServer().catch((err) => {
  logger.fatal({ err }, 'Server boot failed — shutting down');
  process.exit(1);
});
