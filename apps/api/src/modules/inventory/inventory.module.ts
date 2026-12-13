import { Body, ConflictException, Controller, Get, Injectable, Module, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { isCompanyWideRole } from '@multi-store-retail-erp/rbac';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { StockMovementRequestSchema } from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { MaintenanceService } from '../../common/maintenance.service';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveLocationAccess, resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

@Injectable()
export class InventoryService {
  constructor(private readonly supabaseService: SupabaseService) {}

  async applyMovement(params: {
    tenantId: string;
    locationId: string;
    variantId: string;
    quantityDelta: number;
    eventKey: string;
    reason: string;
    allowNegative?: boolean;
  }) {
    const db = this.supabaseService.admin;

    const { data: existingEvent } = await db
      .from('stock_movements')
      .select('id')
      .eq('tenant_id', params.tenantId)
      .eq('event_key', params.eventKey)
      .maybeSingle();

    if (existingEvent) {
      const { data: bal } = await db
        .from('stock_balances')
        .select('quantity')
        .eq('tenant_id', params.tenantId)
        .eq('location_id', params.locationId)
        .eq('variant_id', params.variantId)
        .maybeSingle();
      return { applied: false, duplicate: true, newQuantity: Number(bal?.quantity ?? 0) };
    }

    const { data: currentRow } = await db
      .from('stock_balances')
      .select('quantity')
      .eq('tenant_id', params.tenantId)
      .eq('location_id', params.locationId)
      .eq('variant_id', params.variantId)
      .maybeSingle();

    const currentQty = Number(currentRow?.quantity ?? 0);
    const nextQty = Math.round((currentQty + params.quantityDelta) * 1000) / 1000;

    if (!params.allowNegative && nextQty < 0) {
      throw new ConflictException(
        `Insufficient stock for variant ${params.variantId}: available ${currentQty}, delta ${params.quantityDelta}`,
      );
    }

    await db.from('stock_balances').upsert(
      {
        tenant_id: params.tenantId,
        location_id: params.locationId,
        variant_id: params.variantId,
        quantity: nextQty,
      },
      { onConflict: 'tenant_id,location_id,variant_id' },
    );

    await db.from('stock_movements').insert({
      tenant_id: params.tenantId,
      location_id: params.locationId,
      variant_id: params.variantId,
      quantity_delta: params.quantityDelta,
      event_key: params.eventKey,
      reason: params.reason,
    });

    return { applied: true, duplicate: false, newQuantity: nextQty };
  }
}

@ApiTags('Inventory')
@ApiBearerAuth()
@Controller('inventory')
export class InventoryController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly inventoryService: InventoryService,
    private readonly maintenanceService: MaintenanceService,
  ) {}

  @Get('balances')
  @RequirePermissions('inventory.stock:view', 'pos.billing:view')
  @ApiOperation({ summary: 'Get stock balances scoped by authorized store/location' })
  async balances(@CurrentUser() user: AuthenticatedContext, @Query('locationId') locationId?: string) {
    const tid = resolveTenantId(user);
    let q = this.supabaseService.admin
      .from('stock_balances')
      .select('location_id, variant_id, quantity, product_variants(sku, selling_price, products(name, hsn)), locations(name, kind)')
      .eq('tenant_id', tid);
    if (locationId) {
      resolveLocationAccess(user, locationId);
      q = q.eq('location_id', locationId);
    } else if (!isCompanyWideRole(user) && user.locationIds.length > 0) {
      q = q.in('location_id', user.locationIds);
    }
    return unwrapSupabase(await q, 'List stock balances');
  }

  @Get('movements')
  @RequirePermissions('inventory.stock:view', 'reports.inventory:view')
  @ApiOperation({ summary: 'Get immutable stock movement ledger' })
  async movements(@CurrentUser() user: AuthenticatedContext, @Query('locationId') locationId?: string) {
    const tid = resolveTenantId(user);
    let q = this.supabaseService.admin
      .from('stock_movements')
      .select('*')
      .eq('tenant_id', tid)
      .order('created_at', { ascending: false })
      .limit(200);
    if (locationId) {
      resolveLocationAccess(user, locationId);
      q = q.eq('location_id', locationId);
    }
    return unwrapSupabase(await q, 'List stock movements');
  }

  @Post('movements')
  @RequirePermissions('inventory.stock:create', 'inventory.adjustments:create', 'inventory.stock:adjust_stock')
  @ApiOperation({ summary: 'Post idempotent inward, outward, adjustment, or transfer stock movement' })
  async postMovement(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(StockMovementRequestSchema))
    body: z.infer<typeof StockMovementRequestSchema>,
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.locationId);
    await this.maintenanceService.assertWritable({
      tenantId: tid,
      locationId: body.locationId,
      operation: `Inventory ${body.kind}`,
    });
    if (body.kind === 'transfer') {
      if (!body.destinationLocationId || body.destinationLocationId === body.locationId) {
        throw new ConflictException('Valid distinct destinationLocationId is required for transfer');
      }
      resolveLocationAccess(user, body.destinationLocationId);
    }

    const results = [];
    for (const [idx, item] of body.items.entries()) {
      if (body.kind === 'transfer' && body.destinationLocationId) {
        await this.inventoryService.applyMovement({
          tenantId: tid,
          locationId: body.locationId,
          variantId: item.variantId,
          quantityDelta: -item.quantity,
          eventKey: `${body.idempotencyKey}:out:${idx}`,
          reason: `transfer_out:${body.reason}`,
        });
        const destRes = await this.inventoryService.applyMovement({
          tenantId: tid,
          locationId: body.destinationLocationId,
          variantId: item.variantId,
          quantityDelta: item.quantity,
          eventKey: `${body.idempotencyKey}:in:${idx}`,
          reason: `transfer_in:${body.reason}`,
        });
        results.push(destRes);
      } else {
        const sign = body.kind === 'outward' ? -1 : 1;
        results.push(
          await this.inventoryService.applyMovement({
            tenantId: tid,
            locationId: body.locationId,
            variantId: item.variantId,
            quantityDelta: sign * item.quantity,
            eventKey: `${body.idempotencyKey}:${idx}`,
            reason: `${body.kind}:${body.reason}`,
          }),
        );
      }
    }
    return { ok: true, results };
  }
}

@Module({
  controllers: [InventoryController],
  providers: [InventoryService],
  exports: [InventoryService],
})
export class InventoryModule {}
