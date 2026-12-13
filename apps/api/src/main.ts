import { createConfiguredApp } from './app.factory';

async function bootstrap() {
  const { app, env, logger } = await createConfiguredApp();
  await app.listen(env.API_PORT, env.API_HOST);
  logger.log(
    `API listening on http://${env.API_HOST}:${env.API_PORT}/api/v1 (Swagger: /api/docs)`,
    'Bootstrap',
  );
}

void bootstrap();
