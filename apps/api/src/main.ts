import 'reflect-metadata';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import helmet from 'helmet';
import { loadServerEnv } from '@multi-store-retail-erp/config';
import { AppModule } from './app.module';
import { StructuredLogger } from './common/structured-logger';

const rootEnvPath = resolve(process.cwd(), '../../.env');
const localEnvPath = resolve(process.cwd(), '.env');
if (typeof process.loadEnvFile === 'function') {
  if (existsSync(rootEnvPath)) process.loadEnvFile(rootEnvPath);
  else if (existsSync(localEnvPath)) process.loadEnvFile(localEnvPath);
}

async function bootstrap() {
  const env = loadServerEnv(process.env);
  const logger = new StructuredLogger();

  const app = await NestFactory.create<NestExpressApplication>(AppModule, { logger });
  app.useBodyParser('json', { limit: '10mb' });
  app.useBodyParser('urlencoded', { limit: '10mb', extended: true });
  app.use(helmet());
  app.setGlobalPrefix('api/v1');

  const origins = env.CORS_ORIGINS.split(',').map((o) => o.trim()).filter(Boolean);
  app.enableCors({
    origin: origins,
    credentials: true,
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  });

  const swaggerConfig = new DocumentBuilder()
    .setTitle('Single Company, Multi-Store Retail ERP API')
    .setDescription(
      'Enterprise Retail ERP REST API with Supabase Auth, Employee RBAC, GST Billing, Inventory, Transfers, Stock Audit & Payments',
    )
    .setVersion('1.0.0')
    .addBearerAuth()
    .build();

  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);

  await app.listen(env.API_PORT, env.API_HOST);
  logger.log(
    `API listening on http://${env.API_HOST}:${env.API_PORT}/api/v1 (Swagger: /api/docs)`,
    'Bootstrap',
  );
}

void bootstrap();
