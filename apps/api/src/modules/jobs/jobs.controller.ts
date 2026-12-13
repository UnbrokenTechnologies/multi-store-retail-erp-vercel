import {
  Body,
  Controller,
  ForbiddenException,
  Get,
  Headers,
  Param,
  Post,
  Query,
  UnauthorizedException,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { timingSafeEqual } from 'node:crypto';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { Public, RequirePermissions } from '../../common/permissions.decorator';
import { resolveTenantId } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { JobsService } from './jobs.service';

const EnqueueJobSchema = z.object({
  jobType: z.string().min(3).max(80),
  payload: z.record(z.unknown()).optional(),
  idempotencyKey: z.string().min(6).max(120).optional(),
  priority: z.number().int().min(1).max(1000).optional(),
  maxAttempts: z.number().int().min(1).max(10).optional(),
});

function verifyCronSecret(authHeader?: string, cronHeader?: string): void {
  const expected = process.env.CRON_SECRET?.trim();
  if (!expected) {
    throw new UnauthorizedException('CRON_SECRET is not configured on backend');
  }
  const bearer = authHeader?.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const provided = bearer || cronHeader?.trim() || '';
  if (!provided) {
    throw new UnauthorizedException('Missing cron authorization secret');
  }
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    throw new UnauthorizedException('Invalid cron secret');
  }
  if (process.env.VERCEL_ENV === 'preview' && process.env.ALLOW_PREVIEW_CRON !== 'true') {
    throw new ForbiddenException('Production cron endpoints cannot run on preview deployments');
  }
}

@ApiTags('Durable Background Jobs')
@ApiBearerAuth()
@Controller('jobs')
export class JobsController {
  constructor(private readonly jobsService: JobsService) {}

  @Get()
  @RequirePermissions('jobs.view', 'backup.view')
  @ApiOperation({ summary: 'List durable PostgreSQL-backed background jobs' })
  async list(@CurrentUser() user: AuthenticatedContext, @Query('status') status?: string) {
    return this.jobsService.listJobs(resolveTenantId(user), status);
  }

  @Post('enqueue')
  @RequirePermissions('jobs.manage', 'backup.create')
  @ApiOperation({ summary: 'Enqueue a durable idempotent background job' })
  async enqueue(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(EnqueueJobSchema)) body: z.infer<typeof EnqueueJobSchema>,
  ) {
    return this.jobsService.enqueueJob({
      tenantId: resolveTenantId(user),
      jobType: body.jobType,
      payload: body.payload,
      idempotencyKey: body.idempotencyKey,
      priority: body.priority,
      maxAttempts: body.maxAttempts,
      requestedByEmployeeId: user.employeeId,
    });
  }

  @Post('process')
  @RequirePermissions('jobs.manage', 'backup.create')
  @ApiOperation({ summary: 'Claim and process a bounded batch of due durable jobs' })
  async processBatch(@CurrentUser() user: AuthenticatedContext, @Query('limit') limit?: string) {
    const n = Math.max(1, Math.min(10, Number(limit || 5)));
    return this.jobsService.processDueJobs(resolveTenantId(user), `api-${user.employeeId.slice(0, 8)}`, n);
  }

  @Post(':id/cancel')
  @RequirePermissions('jobs.manage', 'backup.create')
  @ApiOperation({ summary: 'Cancel a queued or failed durable job' })
  async cancel(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    return this.jobsService.cancelJob(resolveTenantId(user), id);
  }
}

@ApiTags('Internal Serverless Cron Endpoints')
@Controller('internal/cron')
export class InternalCronController {
  constructor(private readonly jobsService: JobsService) {}

  @Public()
  @Get(':cronName')
  @ApiOperation({ summary: 'Vercel / Cloudflare / Supabase Cron GET trigger protected by CRON_SECRET' })
  async handleGet(
    @Param('cronName') cronName: string,
    @Headers('authorization') authorization?: string,
    @Headers('x-cron-secret') cronSecret?: string,
    @Query('process') processFlag?: string,
  ) {
    verifyCronSecret(authorization, cronSecret);
    return this.jobsService.triggerCronSchedule({
      cronName,
      triggeredBy: process.env.VERCEL === '1' ? 'vercel_cron' : 'external_cron',
      processImmediately: processFlag !== 'false',
    });
  }

  @Public()
  @Post(':cronName')
  @ApiOperation({ summary: 'External / Task Scheduler Cron POST trigger protected by CRON_SECRET' })
  async handlePost(
    @Param('cronName') cronName: string,
    @Headers('authorization') authorization?: string,
    @Headers('x-cron-secret') cronSecret?: string,
    @Query('process') processFlag?: string,
  ) {
    verifyCronSecret(authorization, cronSecret);
    return this.jobsService.triggerCronSchedule({
      cronName,
      triggeredBy: process.env.VERCEL === '1' ? 'vercel_cron' : 'external_cron',
      processImmediately: processFlag !== 'false',
    });
  }
}
