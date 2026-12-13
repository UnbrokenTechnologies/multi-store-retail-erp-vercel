import { Body, Controller, Get, NotFoundException, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import {
  ApproveRecoveryRequestSchema,
  CreateRecoveryRequestSchema,
  ExecuteRecoveryRequestSchema,
  MaintenanceControlSchema,
  RecoveryPreviewSchema,
  ResolveSyncQuarantineSchema,
  UndoRecoveryRequestSchema,
} from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { MaintenanceService } from '../../common/maintenance.service';
import { RequirePermissions } from '../../common/permissions.decorator';
import { resolveCompanyId, resolveTenantId } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { BackupService } from '../backup/backup.service';
import { RecoveryService } from './recovery.service';

@ApiTags('Recovery, Smart Rollback & Disaster Recovery')
@ApiBearerAuth()
@Controller('recovery')
export class RecoveryController {
  constructor(
    private readonly recoveryService: RecoveryService,
    private readonly backupService: BackupService,
  ) {}

  @Get('restore-points')
  @RequirePermissions('recovery.view')
  @ApiOperation({ summary: 'Get verified restore snapshots and honest PITR availability status' })
  async restorePoints(@CurrentUser() user: AuthenticatedContext) {
    return this.recoveryService.getRestorePoints(resolveTenantId(user));
  }

  @Post('preview')
  @RequirePermissions('recovery.preview')
  @ApiOperation({ summary: 'Analyze date/store/transaction recovery impact and dependencies with stale-plan hash' })
  async preview(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(RecoveryPreviewSchema))
    body: z.infer<typeof RecoveryPreviewSchema>,
  ) {
    return this.recoveryService.previewRecovery(user, resolveTenantId(user), body);
  }

  @Post('requests')
  @RequirePermissions(
    'recovery.request',
    'recovery.store',
    'recovery.transaction',
    'recovery.full_database',
  )
  @ApiOperation({ summary: 'Submit an approved-preview recovery request bound to deterministic planHash' })
  async createRequest(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreateRecoveryRequestSchema))
    body: z.infer<typeof CreateRecoveryRequestSchema>,
  ) {
    const tid = resolveTenantId(user);
    const cid = resolveCompanyId(user);
    return this.recoveryService.createRequest(user, tid, cid, body);
  }

  @Post('requests/:id/approve')
  @RequirePermissions('recovery.approve')
  @ApiOperation({ summary: 'Approve or reject a pending recovery request (enforces dual control)' })
  async approve(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ApproveRecoveryRequestSchema))
    body: z.infer<typeof ApproveRecoveryRequestSchema>,
  ) {
    return this.recoveryService.decideRequest(user, resolveTenantId(user), id, body);
  }

  @Post('requests/:id/execute')
  @RequirePermissions('recovery.execute')
  @ApiOperation({
    summary:
      'Re-authenticate password, lock maintenance mode, create & verify safety backup, and execute recovery',
  })
  async execute(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ExecuteRecoveryRequestSchema))
    body: z.infer<typeof ExecuteRecoveryRequestSchema>,
  ) {
    return this.recoveryService.executeRequest(user, resolveTenantId(user), id, body);
  }

  @Post('requests/:id/cancel')
  @RequirePermissions('recovery.request', 'recovery.approve')
  @ApiOperation({ summary: 'Cancel a pending or approved recovery request prior to execution' })
  async cancel(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    return this.recoveryService.cancelRequest(user, resolveTenantId(user), id);
  }

  @Post('requests/:id/undo')
  @RequirePermissions('recovery.undo')
  @ApiOperation({ summary: 'Safely undo an executed recovery with fresh safety backup and audit trail' })
  async undo(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UndoRecoveryRequestSchema))
    body: z.infer<typeof UndoRecoveryRequestSchema>,
  ) {
    return this.recoveryService.undoRecovery(user, resolveTenantId(user), id, body);
  }

  @Get('jobs/:id')
  @RequirePermissions('recovery.view')
  @ApiOperation({ summary: 'Get detailed execution status, validation report, and rollback ledger for a recovery job' })
  async getJob(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const history = await this.recoveryService.getHistory(resolveTenantId(user));
    const job = history.jobs.find((j) => j.id === id);
    if (!job) throw new NotFoundException(`Recovery job ${id} not found`);
    return job;
  }

  @Get('history')
  @RequirePermissions('recovery.view', 'recovery.audit.view')
  @ApiOperation({ summary: 'Get recovery requests, executed jobs, epoch history, and immutable DR audit logs' })
  async history(@CurrentUser() user: AuthenticatedContext) {
    return this.recoveryService.getHistory(resolveTenantId(user));
  }

  @Get('sync-conflicts')
  @RequirePermissions('sync.quarantine.review', 'recovery.view')
  @ApiOperation({ summary: 'List quarantined offline transactions and legacy sync conflicts' })
  async syncConflicts(@CurrentUser() user: AuthenticatedContext) {
    return this.recoveryService.listSyncConflicts(resolveTenantId(user));
  }

  @Post('sync-conflicts/:id/resolve')
  @RequirePermissions('sync.quarantine.review', 'inventory.adjustments:approve')
  @ApiOperation({ summary: 'Resolve a quarantined offline transaction safely without silent deletion' })
  async resolveSyncConflict(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(ResolveSyncQuarantineSchema))
    body: z.infer<typeof ResolveSyncQuarantineSchema>,
  ) {
    return this.recoveryService.resolveSyncConflict(user, resolveTenantId(user), id, body);
  }
}

@ApiTags('Maintenance Mode & Sync Epoch')
@ApiBearerAuth()
@Controller('maintenance')
export class MaintenanceController {
  constructor(
    private readonly maintenanceService: MaintenanceService,
    private readonly backupService: BackupService,
  ) {}

  @Get('status')
  @ApiOperation({ summary: 'Get current single-company maintenance lock and recovery epoch state' })
  async status(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const [maintenance, epoch] = await Promise.all([
      this.maintenanceService.getMaintenanceState(tid),
      this.maintenanceService.getEpochState(tid),
    ]);
    return { maintenance, epoch };
  }

  @Post('control')
  @RequirePermissions('maintenance.manage')
  @ApiOperation({ summary: 'Activate or deactivate centralized, store-wise, or read-only maintenance mode' })
  async control(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(MaintenanceControlSchema))
    body: z.infer<typeof MaintenanceControlSchema>,
  ) {
    const tid = resolveTenantId(user);
    const next = await this.maintenanceService.setMaintenance({
      tenantId: tid,
      active: body.active,
      mode: body.mode,
      reason: body.reason,
      actorEmployeeId: user.employeeId,
      locationIds: body.locationIds,
      registerIds: body.registerIds,
      scheduledUntilIso: body.scheduledUntilIso ?? null,
      bypassIntegrityCheck: body.bypassIntegrityCheck,
    });
    await this.backupService.appendRecoveryAuditLog({
      tenantId: tid,
      employeeId: user.employeeId,
      action: body.active ? 'maintenance:activated' : 'maintenance:deactivated',
      targetType: 'maintenance_session',
      targetId: next.id,
      details: { mode: body.mode, reason: body.reason },
    });
    return next;
  }
}
