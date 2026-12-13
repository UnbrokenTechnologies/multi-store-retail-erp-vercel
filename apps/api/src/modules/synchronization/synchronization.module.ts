import { Body, Controller, Get, Module, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  assertOfflinePaymentAllowed,
  detectStockConflict,
  validateSyncEpochAndGeneration,
} from '@multi-store-retail-erp/sync-engine';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { MaintenanceService } from '../../common/maintenance.service';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveLocationAccess, resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { InventoryModule, InventoryService } from '../inventory/inventory.module';

const SyncBatchSchema = z.object({
  deviceId: z.string().uuid(),
  recoveryEpoch: z.number().int().positive().optional(),
  syncGeneration: z.string().max(120).optional(),
  events: z
    .array(
      z.object({
        eventKey: z.string().min(8),
        locationId: z.string().uuid(),
        operation: z.enum(['offline_cash_sale', 'offline_customer_draft']),
        recoveryEpoch: z.number().int().positive().optional(),
        syncGeneration: z.string().max(120).optional(),
        payload: z.object({
          items: z
            .array(z.object({ variantId: z.string().uuid(), quantity: z.number().positive() }))
            .optional(),
          payments: z.array(z.object({ method: z.string(), amountMinor: z.number().int().positive() })).optional(),
        }),
      }),
    )
    .min(1),
});

@ApiTags('Offline Synchronization')
@ApiBearerAuth()
@Controller('sync')
export class SynchronizationController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly inventoryService: InventoryService,
    private readonly maintenanceService: MaintenanceService,
  ) {}

  @Get('conflicts')
  @RequirePermissions('sync.offline:create', 'inventory.stock:view')
  @ApiOperation({ summary: 'List unresolved offline sync conflicts' })
  async listConflicts(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin.from('sync_conflicts').select('*').eq('tenant_id', tid),
      'List sync conflicts',
    );
  }

  @Post('events')
  @RequirePermissions('sync.offline:create')
  @ApiOperation({ summary: 'Ingest offline outbox events with idempotency and conflict detection' })
  async ingest(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(SyncBatchSchema)) body: z.infer<typeof SyncBatchSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const epochState = await this.maintenanceService.getSyncEpochContext(tid);
    const outcomes = [];

    for (const ev of body.events) {
      resolveLocationAccess(user, ev.locationId);

      const { data: dup } = await db
        .from('sync_events')
        .select('id, status')
        .eq('tenant_id', tid)
        .eq('event_key', ev.eventKey)
        .maybeSingle();

      if (dup) {
        outcomes.push({ eventKey: ev.eventKey, status: 'duplicate' });
        continue;
      }

      if (ev.operation === 'offline_cash_sale') {
        assertOfflinePaymentAllowed((ev.payload.payments ?? []).map((p) => p.method));
      }

      const epochCheck = validateSyncEpochAndGeneration({
        deviceEpoch: ev.recoveryEpoch ?? body.recoveryEpoch,
        deviceSyncGeneration: ev.syncGeneration ?? body.syncGeneration,
        locationId: ev.locationId,
        epochState,
      });

      if (epochCheck.quarantine) {
        const qRes = await db
          .from('settings')
          .select('value')
          .eq('tenant_id', tid)
          .eq('key', 'dr.sync_quarantine')
          .maybeSingle();
        const qList = Array.isArray(qRes.data?.value) ? [...(qRes.data.value as Array<Record<string, unknown>>)] : [];
        if (!qList.some((x) => x.eventKey === ev.eventKey)) {
          qList.unshift({
            id: randomUUID(),
            deviceId: body.deviceId,
            locationId: ev.locationId,
            eventKey: ev.eventKey,
            deviceEpoch: ev.recoveryEpoch ?? body.recoveryEpoch ?? 1,
            serverEpoch: epochState.epochNumber,
            syncGeneration: ev.syncGeneration ?? body.syncGeneration ?? null,
            payload: ev.payload,
            reason: epochCheck.reason || 'Quarantined pending recovery review',
            status: 'quarantined',
            createdAt: new Date().toISOString(),
          });
          await db
            .from('settings')
            .upsert({ tenant_id: tid, key: 'dr.sync_quarantine', value: qList.slice(0, 200) }, { onConflict: 'tenant_id,key' });
        }
        outcomes.push({
          eventKey: ev.eventKey,
          status: 'quarantined',
          reason: epochCheck.reason,
        });
        continue;
      }

      const eventRow = unwrapSupabase(
        await db
          .from('sync_events')
          .insert({
            tenant_id: tid,
            device_id: body.deviceId,
            event_key: ev.eventKey,
            payload: ev.payload,
            status: 'processing',
          })
          .select()
          .single(),
        'Record sync event',
      );

      let conflictDetected = false;
      for (const [idx, item] of (ev.payload.items ?? []).entries()) {
        const { data: bal } = await db
          .from('stock_balances')
          .select('quantity')
          .eq('tenant_id', tid)
          .eq('location_id', ev.locationId)
          .eq('variant_id', item.variantId)
          .maybeSingle();
        const centralQty = Number(bal?.quantity ?? 0);
        const check = detectStockConflict({
          centralAvailableQty: centralQty,
          offlineDeductedQty: item.quantity,
        });
        if (check.hasConflict) {
          conflictDetected = true;
          await db.from('sync_conflicts').insert({
            tenant_id: tid,
            event_id: eventRow.id,
            details: { variantId: item.variantId, reason: check.reason },
            status: 'open',
          });
        } else {
          await this.inventoryService.applyMovement({
            tenantId: tid,
            locationId: ev.locationId,
            variantId: item.variantId,
            quantityDelta: -item.quantity,
            eventKey: `sync:${ev.eventKey}:${idx}`,
            reason: 'sale',
          });
        }
      }

      const finalStatus = conflictDetected ? 'conflict' : 'synced';
      await db.from('sync_events').update({ status: finalStatus }).eq('id', eventRow.id);
      outcomes.push({ eventKey: ev.eventKey, status: finalStatus });
    }

    await db.from('sync_checkpoints').insert({
      tenant_id: tid,
      device_id: body.deviceId,
      cursor_value: new Date().toISOString(),
    });

    return {
      recoveryEpoch: epochState.epochNumber,
      syncGeneration: epochState.syncGeneration,
      masterDataVersion: epochState.masterDataVersion,
      maintenanceActive: epochState.maintenanceActive,
      outcomes,
    };
  }

  @Post('conflicts/:id/resolve')
  @RequirePermissions('inventory.adjustments:approve')
  @ApiOperation({ summary: 'Manually resolve an offline sync conflict' })
  async resolveConflict(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('sync_conflicts')
        .update({ status: 'resolved' })
        .eq('tenant_id', tid)
        .eq('id', id)
        .select()
        .single(),
      'Resolve sync conflict',
    );
  }
}

@Module({ imports: [InventoryModule], controllers: [SynchronizationController] })
export class SynchronizationModule {}
