import { Body, Controller, Get, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { assertPoTransition, evaluateGoodsReceiptProgress, type PurchaseOrderStatus } from '@multi-store-retail-erp/purchase-engine';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { MaintenanceService } from '../../common/maintenance.service';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveLocationAccess, resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { InventoryModule, InventoryService } from '../inventory/inventory.module';

const CreatePurchaseOrderSchema = z.object({
  documentNo: z.string().min(2),
  supplierId: z.string().uuid(),
  locationId: z.string().uuid(),
  items: z
    .array(
      z.object({
        variantId: z.string().uuid(),
        quantity: z.number().positive(),
        unitCostMinor: z.number().int().min(0),
      }),
    )
    .min(1),
});

const CreateGrnSchema = z.object({
  purchaseOrderId: z.string().uuid(),
  documentNo: z.string().min(2),
  locationId: z.string().uuid(),
  items: z
    .array(
      z.object({
        variantId: z.string().uuid(),
        quantity: z.number().positive(),
        unitCostMinor: z.number().int().min(0),
      }),
    )
    .min(1),
});

const PurchaseReturnSchema = z.object({
  documentNo: z.string().min(2),
  supplierId: z.string().uuid(),
  locationId: z.string().uuid(),
  items: z
    .array(
      z.object({
        variantId: z.string().uuid(),
        quantity: z.number().positive(),
        unitCostMinor: z.number().int().min(0),
      }),
    )
    .min(1),
});

@ApiTags('Purchases')
@ApiBearerAuth()
@Controller('purchases')
export class PurchasesController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly inventoryService: InventoryService,
    private readonly maintenanceService: MaintenanceService,
  ) {}

  @Get('orders')
  @RequirePermissions('purchases.orders:view')
  @ApiOperation({ summary: 'List centralized and store-wise purchase orders with GRN receipts' })
  async listOrders(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('purchase_orders')
        .select('*, purchase_orders_items(*), goods_receipts(*, goods_receipts_items(*))')
        .eq('tenant_id', tid)
        .order('created_at', { ascending: false }),
      'List purchase orders',
    );
  }

  @Post('orders')
  @RequirePermissions('purchases.orders:create')
  @ApiOperation({ summary: 'Create purchase order' })
  async createOrder(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreatePurchaseOrderSchema))
    body: z.infer<typeof CreatePurchaseOrderSchema>,
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.locationId);
    await this.maintenanceService.assertWritable({
      tenantId: tid,
      locationId: body.locationId,
      operation: 'Purchase order creation',
    });
    const db = this.supabaseService.admin;
    const po = unwrapSupabase(
      await db
        .from('purchase_orders')
        .insert({
          tenant_id: tid,
          document_no: body.documentNo,
          supplier_id: body.supplierId,
          location_id: body.locationId,
          status: 'draft',
        })
        .select()
        .single(),
      'Create purchase order',
    );
    await db.from('purchase_orders_items').insert(
      body.items.map((i) => ({
        tenant_id: tid,
        document_id: po.id,
        variant_id: i.variantId,
        quantity: i.quantity,
        unit_cost_minor: i.unitCostMinor,
      })),
    );
    return po;
  }

  @Patch('orders/:id/approve')
  @RequirePermissions('purchases.orders:approve')
  @ApiOperation({ summary: 'Approve purchase order' })
  async approveOrder(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const po = unwrapSupabase(
      await db.from('purchase_orders').select('id, status').eq('tenant_id', tid).eq('id', id).single(),
      'Lookup purchase order',
    );
    assertPoTransition(po.status as PurchaseOrderStatus, 'approved');
    return unwrapSupabase(
      await db
        .from('purchase_orders')
        .update({ status: 'approved' })
        .eq('tenant_id', tid)
        .eq('id', id)
        .select()
        .single(),
      'Approve purchase order',
    );
  }

  @Post('grn')
  @RequirePermissions('purchases.receipts:create', 'purchases.receipts:receive_stock')
  @ApiOperation({ summary: 'Post partial or full Goods Receipt Note and increment store stock atomically' })
  async createGrn(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreateGrnSchema)) body: z.infer<typeof CreateGrnSchema>,
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.locationId);
    await this.maintenanceService.assertWritable({
      tenantId: tid,
      locationId: body.locationId,
      operation: 'Goods receipt posting',
    });
    const db = this.supabaseService.admin;

    const po = unwrapSupabase(
      await db
        .from('purchase_orders')
        .select('*, purchase_orders_items(*), goods_receipts(*, goods_receipts_items(*))')
        .eq('tenant_id', tid)
        .eq('id', body.purchaseOrderId)
        .single(),
      'Lookup purchase order for GRN',
    );

    const receivedMap = new Map<string, number>();
    for (const r of (po.goods_receipts ?? []) as Array<{ goods_receipts_items?: Array<{ variant_id: string; quantity: number }> }>) {
      for (const item of r.goods_receipts_items ?? []) {
        receivedMap.set(item.variant_id, (receivedMap.get(item.variant_id) ?? 0) + Number(item.quantity));
      }
    }

    const poLines = ((po.purchase_orders_items ?? []) as Array<{ variant_id: string; quantity: number; unit_cost_minor: number }>).map(
      (i) => ({
        variantId: i.variant_id,
        orderedQuantity: Number(i.quantity),
        receivedSoFarQuantity: receivedMap.get(i.variant_id) ?? 0,
        unitCostMinor: Number(i.unit_cost_minor),
      }),
    );

    const progress = evaluateGoodsReceiptProgress(
      poLines,
      body.items.map((i) => ({ variantId: i.variantId, receiveQuantity: i.quantity })),
    );

    const grn = unwrapSupabase(
      await db
        .from('goods_receipts')
        .insert({
          tenant_id: tid,
          document_no: body.documentNo,
          purchase_order_id: body.purchaseOrderId,
          location_id: body.locationId,
          status: 'posted',
        })
        .select()
        .single(),
      'Create GRN',
    );

    await db.from('goods_receipts_items').insert(
      body.items.map((i) => ({
        tenant_id: tid,
        document_id: grn.id,
        variant_id: i.variantId,
        quantity: i.quantity,
        unit_cost_minor: i.unitCostMinor,
      })),
    );

    for (const [idx, item] of body.items.entries()) {
      await this.inventoryService.applyMovement({
        tenantId: tid,
        locationId: body.locationId,
        variantId: item.variantId,
        quantityDelta: item.quantity,
        eventKey: `grn:${grn.id}:${idx}`,
        reason: 'purchase_receipt',
      });
    }

    await db
      .from('purchase_orders')
      .update({ status: progress.nextStatus })
      .eq('tenant_id', tid)
      .eq('id', body.purchaseOrderId);

    return { grn, nextPoStatus: progress.nextStatus, lineSummary: progress.lineSummary };
  }

  @Post('returns')
  @RequirePermissions('purchases.orders:create')
  @ApiOperation({ summary: 'Post purchase return to supplier and deduct stock atomically' })
  async createPurchaseReturn(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(PurchaseReturnSchema)) body: z.infer<typeof PurchaseReturnSchema>,
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.locationId);
    const db = this.supabaseService.admin;

    const pr = unwrapSupabase(
      await db
        .from('purchase_returns')
        .insert({
          tenant_id: tid,
          document_no: body.documentNo,
          supplier_id: body.supplierId,
          location_id: body.locationId,
          status: 'posted',
        })
        .select()
        .single(),
      'Create purchase return',
    );

    await db.from('purchase_returns_items').insert(
      body.items.map((i) => ({
        tenant_id: tid,
        document_id: pr.id,
        variant_id: i.variantId,
        quantity: i.quantity,
        unit_cost_minor: i.unitCostMinor,
      })),
    );

    for (const [idx, item] of body.items.entries()) {
      await this.inventoryService.applyMovement({
        tenantId: tid,
        locationId: body.locationId,
        variantId: item.variantId,
        quantityDelta: -item.quantity,
        eventKey: `purchase-return:${pr.id}:${idx}`,
        reason: 'purchase_return',
      });
    }

    return pr;
  }
}

@Module({
  imports: [InventoryModule],
  controllers: [PurchasesController],
})
export class PurchasesModule {}
