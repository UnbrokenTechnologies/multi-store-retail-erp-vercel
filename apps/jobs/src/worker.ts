import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '@multi-store-retail-erp/api/dist/app.module';
import { loadWorkspaceEnvOnce } from '@multi-store-retail-erp/api/dist/app.factory';
import { SingleCompanyService } from '@multi-store-retail-erp/api/dist/common/single-company.service';
import { JobsService } from '@multi-store-retail-erp/api/dist/modules/jobs/jobs.service';

async function runWorker() {
  loadWorkspaceEnvOnce();
  process.env.DISABLE_IN_PROCESS_SCHEDULER = 'true';

  const appCtx = await NestFactory.createApplicationContext(AppModule, {
    logger: ['log', 'warn', 'error'],
  });

  const singleCompany = appCtx.get(SingleCompanyService);
  const jobsService = appCtx.get(JobsService);
  const workerId = `local-worker-${process.pid}`;
  const runOnce = process.argv.includes('--once');

  const tick = async () => {
    const binding = await singleCompany.getBinding();
    await jobsService.triggerCronSchedule({
      cronName: 'tick',
      triggeredBy: workerId,
      processImmediately: false,
    });
    const result = await jobsService.processDueJobs(binding.internalTenantId, workerId, 5);
    if (result.processed > 0) {
      console.log(`[${new Date().toISOString()}] Processed durable jobs:`, result);
    }
  };

  await tick();
  if (runOnce) {
    await appCtx.close();
    return;
  }

  console.log(`Durable jobs worker (${workerId}) active. Polling every 30s...`);
  const timer = setInterval(() => {
    void tick().catch((err) => {
      console.error('[jobs-worker] tick error:', err instanceof Error ? err.message : err);
    });
  }, 30_000);

  const shutdown = async () => {
    clearInterval(timer);
    await appCtx.close();
    process.exit(0);
  };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}

void runWorker();
