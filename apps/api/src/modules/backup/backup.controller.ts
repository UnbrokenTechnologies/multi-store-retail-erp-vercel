import {
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import {
  LocalBackupReportSchema,
  ManualBackupSchema,
  UpdateBackupSettingsSchema,
} from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { resolveCompanyId, resolveLocationAccess, resolveTenantId } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { BackupService } from './backup.service';

@ApiTags('Backup Engine & Artifacts')
@ApiBearerAuth()
@Controller('backups')
export class BackupController {
  constructor(private readonly backupService: BackupService) {}

  @Get()
  @RequirePermissions('backup.view')
  @ApiOperation({ summary: 'List backup overview metrics, jobs, artifacts, verifications, and notifications' })
  async list(
    @CurrentUser() user: AuthenticatedContext,
    @Query('fromDate') fromDate?: string,
    @Query('toDate') toDate?: string,
    @Query('backupType') backupType?: string,
    @Query('status') status?: string,
    @Query('locationId') locationId?: string,
  ) {
    const tid = resolveTenantId(user);
    return this.backupService.listOverview(tid, {
      fromDate,
      toDate,
      backupType,
      status,
      locationId,
    });
  }

  @Get('local-devices')
  @RequirePermissions('backup.view')
  @ApiOperation({ summary: 'List reported local POS SQLite and IndexedDB backup statuses' })
  async listLocalDevices(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const overview = await this.backupService.listOverview(tid);
    return overview.localDevices;
  }

  @Post('local-report')
  @RequirePermissions('sync.offline:create', 'backup.view')
  @ApiOperation({ summary: 'Report local POS terminal SQLite/IndexedDB backup telemetry and checksum' })
  async reportLocal(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(LocalBackupReportSchema))
    body: z.infer<typeof LocalBackupReportSchema>,
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.locationId);
    return this.backupService.reportLocalDeviceBackup(user, tid, body);
  }

  @Post('manual')
  @RequirePermissions('backup.create')
  @ApiOperation({ summary: 'Execute an encrypted, verified backup snapshot on demand' })
  async createManual(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(ManualBackupSchema)) body: z.infer<typeof ManualBackupSchema>,
  ) {
    const tid = resolveTenantId(user);
    const cid = resolveCompanyId(user);
    if (body.locationId) resolveLocationAccess(user, body.locationId);
    return this.backupService.executeBackup({
      tenantId: tid,
      companyId: cid,
      backupType: body.backupType,
      reason: body.reason,
      requestedByEmployeeId: user.employeeId,
      storageProvider: body.storageProvider,
      locationId: body.locationId ?? null,
      includeNonDbManifest: body.includeNonDbManifest,
    });
  }

  @Post('scheduler/tick')
  @RequirePermissions('backup.configure', 'backup.create')
  @ApiOperation({ summary: 'Evaluate Asia/Kolkata backup schedules and execute any due/missed jobs' })
  async triggerSchedulerTick() {
    return this.backupService.runScheduledTick();
  }

  @Post('retention/enforce')
  @RequirePermissions('backup.retention.manage')
  @ApiOperation({ summary: 'Enforce configured backup retention rules while preserving statutory holds' })
  async enforceRetention(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return this.backupService.enforceRetention(user, tid);
  }

  @Get(':id')
  @RequirePermissions('backup.view')
  @ApiOperation({ summary: 'Inspect single backup artifact, verification status, and non-DB manifest' })
  async getOne(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    const overview = await this.backupService.listOverview(tid);
    const artifact = overview.artifacts.find((a) => a.id === id);
    if (!artifact) {
      throw new NotFoundException(`Backup artifact ${id} not found`);
    }
    const job = overview.jobs.find((j) => j.id === artifact.backupJobId) ?? null;
    const verifications = overview.verifications.filter((v) => v.artifactId === id);
    return { artifact, job, verifications };
  }

  @Post(':id/verify')
  @RequirePermissions('backup.verify')
  @ApiOperation({ summary: 'Verify SHA-256 checksum, AES-256-GCM decryption, and gzip integrity of backup' })
  async verify(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    return this.backupService.verifyArtifact(tid, id, user.employeeId);
  }

  @Get(':id/download')
  @RequirePermissions('backup.download')
  @ApiOperation({ summary: 'Generate a short-lived signed download URL for an encrypted backup' })
  async getDownloadLink(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    return this.backupService.issueDownloadLink(user, tid, id);
  }

  @Get(':id/file')
  @RequirePermissions('backup.download')
  @ApiOperation({ summary: 'Download encrypted backup envelope using short-lived signed token' })
  async downloadFile(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Query('token') token: string,
    @Res() res: Response,
  ) {
    const tid = resolveTenantId(user);
    const { filename, content } = await this.backupService.readDownloadEnvelope(user, tid, id, token || '');
    res.setHeader('Content-Type', 'application/octet-stream');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(content);
  }

  @Delete(':id')
  @RequirePermissions('backup.delete', 'backup.retention.manage')
  @ApiOperation({ summary: 'Delete an expired or non-protected backup artifact' })
  async remove(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    return this.backupService.deleteArtifact(user, tid, id);
  }
}

@ApiTags('Backup Settings')
@ApiBearerAuth()
@Controller('backup-settings')
export class BackupSettingsController {
  constructor(private readonly backupService: BackupService) {}

  @Get()
  @RequirePermissions('backup.view')
  @ApiOperation({ summary: 'Get single-company backup schedule, retention, RPO/RTO, and storage settings' })
  async getSettings(@CurrentUser() user: AuthenticatedContext) {
    return this.backupService.getSettings(resolveTenantId(user));
  }

  @Patch()
  @RequirePermissions('backup.configure', 'backup.retention.manage')
  @ApiOperation({ summary: 'Update single-company backup schedules, storage, retention, and alert policies' })
  async updateSettings(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(UpdateBackupSettingsSchema))
    body: z.infer<typeof UpdateBackupSettingsSchema>,
  ) {
    return this.backupService.updateSettings(user, resolveTenantId(user), body);
  }
}
