import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Module,
  Param,
  Patch,
  Post,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { assertTransferTransition, evaluateTransferReceiving } from '@multi-store-retail-erp/inventory-engine';
import type { AuthenticatedContext, StockTransferStatus } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveLocationAccess, resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { InventoryModule, InventoryService } from '../inventory/inventory.module';

const CreateTransferSchema = z.object({
  documentNo: z.string().min(2),
  sourceId: z.string().uuid(),
  destinationId: z.string().uuid(),
  submitForApproval: z.boolean().default(false),
  items: z
    .array(
      z.object({
        variantId: z.string().uuid(),
        quantity: z.number().positive(),
        unitCostMinor: z.number().int().min(0).default(0),
      }),
    )
    .min(1),
});

const ReceiveTransferSchema = z.object({
  documentNo: z.string().min(2),
  items: z
    .array(
      z.object({
        variantId: z.string().uuid(),
        quantity: z.number().positive(),
        shortageQuantity: z.number().min(0).default(0),
      }),
    )
    .min(1),
});

@ApiTags('Stock Transfers')
@ApiBearerAuth()
@Controller('stock-transfers')
export class StockTransferController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly inventoryService: InventoryService,
  ) {}

  private async ensureTransitLocation(tid: string): Promise<string> {
    const db = this.supabaseService.admin;
    const { data: existing } = await db
      .from('locations')
      .select('id')
      .eq('tenant_id', tid)
      .eq('kind', 'transit')
      .limit(1)
      .maybeSingle();
    if (existing) return existing.id as string;

    const created = unwrapSupabase(
      await db.from('locations').insert({ tenant_id: tid, name: 'In-Transit Pool', kind: 'transit' }).select('id').single(),
      'Create transit location',
    );
    return created.id as string;
  }

  @Get()
  @RequirePermissions('inventory.transfers:view')
  @ApiOperation({ summary: 'List store-to-store stock transfers with items and receipts' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('stock_transfers')
        .select('*, stock_transfers_items(*), transfer_receipts(*, transfer_receipt_items(*))')
        .eq('tenant_id', tid)
        .order('created_at', { ascending: false }),
      'List stock transfers',
    );
  }

  @Post()
  @RequirePermissions('inventory.transfers:create')
  @ApiOperation({ summary: 'Create a store-to-store stock transfer request (draft or pending_approval)' })
  async createRequest(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreateTransferSchema)) body: z.infer<typeof CreateTransferSchema>,
  ) {
    if (body.sourceId === body.destinationId) {
      throw new BadRequestException('Source and destination stores must differ');
    }
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.sourceId);
    const db = this.supabaseService.admin;

    const transfer = unwrapSupabase(
      await db
        .from('stock_transfers')
        .insert({
          tenant_id: tid,
          document_no: body.documentNo,
          source_id: body.sourceId,
          destination_id: body.destinationId,
          status: body.submitForApproval ? 'pending_approval' : 'draft',
        })
        .select()
        .single(),
      'Create transfer request',
    );

    await db.from('stock_transfers_items').insert(
      body.items.map((i) => ({
        tenant_id: tid,
        document_id: transfer.id,
        variant_id: i.variantId,
        quantity: i.quantity,
        unit_cost_minor: i.unitCostMinor,
      })),
    );

    return transfer;
  }

  @Patch(':id/approve')
  @RequirePermissions('inventory.transfers:approve')
  @ApiOperation({ summary: 'Approve a transfer request and reserve source stock' })
  async approve(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const transfer = unwrapSupabase(
      await db.from('stock_transfers').select('*, stock_transfers_items(*)').eq('tenant_id', tid).eq('id', id).single(),
      'Lookup stock transfer',
    );

    assertTransferTransition(transfer.status as StockTransferStatus, 'approved');
    const items = (transfer.stock_transfers_items ?? []) as Array<{ variant_id: string; quantity: number }>;

    for (const item of items) {
      await db.from('stock_reservations').insert({
        tenant_id: tid,
        location_id: transfer.source_id,
        variant_id: item.variant_id,
        quantity: item.quantity,
        expires_at: new Date(Date.now() + 7 * 86400_000).toISOString(),
      });
    }

    return unwrapSupabase(
      await db
        .from('stock_transfers')
        .update({ status: 'reserved' })
        .eq('tenant_id', tid)
        .eq('id', id)
        .select()
        .single(),
      'Reserve transfer',
    );
  }

  @Patch(':id/reject')
  @RequirePermissions('inventory.transfers:reject', 'inventory.transfers:approve')
  @ApiOperation({ summary: 'Reject a pending stock transfer request' })
  async reject(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const transfer = unwrapSupabase(
      await db.from('stock_transfers').select('*').eq('tenant_id', tid).eq('id', id).single(),
      'Lookup stock transfer',
    );
    assertTransferTransition(transfer.status as StockTransferStatus, 'rejected');
    return unwrapSupabase(
      await db.from('stock_transfers').update({ status: 'rejected' }).eq('tenant_id', tid).eq('id', id).select().single(),
      'Reject transfer',
    );
  }

  @Patch(':id/cancel')
  @RequirePermissions('inventory.transfers:cancel', 'inventory.transfers:create')
  @ApiOperation({ summary: 'Cancel an un-dispatched transfer and release source stock reservations' })
  async cancel(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const transfer = unwrapSupabase(
      await db.from('stock_transfers').select('*, stock_transfers_items(*)').eq('tenant_id', tid).eq('id', id).single(),
      'Lookup stock transfer',
    );
    assertTransferTransition(transfer.status as StockTransferStatus, 'cancelled');
    resolveLocationAccess(user, transfer.source_id as string);

    const items = (transfer.stock_transfers_items ?? []) as Array<{ variant_id: string }>;
    for (const item of items) {
      await db
        .from('stock_reservations')
        .delete()
        .eq('tenant_id', tid)
        .eq('location_id', transfer.source_id)
        .eq('variant_id', item.variant_id);
    }

    return unwrapSupabase(
      await db.from('stock_transfers').update({ status: 'cancelled' }).eq('tenant_id', tid).eq('id', id).select().single(),
      'Cancel transfer',
    );
  }

  @Post('dispatch')
  @RequirePermissions('inventory.transfers:create', 'inventory.transfers:transfer_stock')
  @ApiOperation({ summary: 'Direct dispatch stock transfer from source store into in-transit pool' })
  async dispatch(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreateTransferSchema)) body: z.infer<typeof CreateTransferSchema>,
  ) {
    if (body.sourceId === body.destinationId) {
      throw new BadRequestException('Source and destination locations must differ');
    }
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.sourceId);
    const db = this.supabaseService.admin;
    const transitLocId = await this.ensureTransitLocation(tid);

    const transfer = unwrapSupabase(
      await db
        .from('stock_transfers')
        .insert({
          tenant_id: tid,
          document_no: body.documentNo,
          source_id: body.sourceId,
          destination_id: body.destinationId,
          status: 'in_transit',
        })
        .select()
        .single(),
      'Create stock transfer',
    );

    await db.from('stock_transfers_items').insert(
      body.items.map((i) => ({
        tenant_id: tid,
        document_id: transfer.id,
        variant_id: i.variantId,
        quantity: i.quantity,
        unit_cost_minor: i.unitCostMinor,
      })),
    );

    for (const [idx, item] of body.items.entries()) {
      await this.inventoryService.applyMovement({
        tenantId: tid,
        locationId: body.sourceId,
        variantId: item.variantId,
        quantityDelta: -item.quantity,
        eventKey: `transfer-out:${transfer.id}:${idx}`,
        reason: 'transfer_out',
      });
      await this.inventoryService.applyMovement({
        tenantId: tid,
        locationId: transitLocId,
        variantId: item.variantId,
        quantityDelta: item.quantity,
        eventKey: `transfer-transit-in:${transfer.id}:${idx}`,
        reason: 'inward',
      });
    }

    return transfer;
  }

  @Post(':id/dispatch')
  @RequirePermissions('inventory.transfers:create', 'inventory.transfers:transfer_stock')
  @ApiOperation({ summary: 'Dispatch an approved/reserved stock transfer into in-transit pool' })
  async dispatchExisting(@CurrentUser() user: AuthenticatedContext, @Param('id') transferId: string) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const transfer = unwrapSupabase(
      await db.from('stock_transfers').select('*, stock_transfers_items(*)').eq('tenant_id', tid).eq('id', transferId).single(),
      'Lookup stock transfer',
    );
    assertTransferTransition(transfer.status as StockTransferStatus, 'dispatched');
    resolveLocationAccess(user, transfer.source_id as string);

    const transitLocId = await this.ensureTransitLocation(tid);
    const items = (transfer.stock_transfers_items ?? []) as Array<{ variant_id: string; quantity: number }>;

    for (const [idx, item] of items.entries()) {
      await this.inventoryService.applyMovement({
        tenantId: tid,
        locationId: transfer.source_id as string,
        variantId: item.variant_id,
        quantityDelta: -Number(item.quantity),
        eventKey: `transfer-out:${transfer.id}:${idx}`,
        reason: 'transfer_out',
      });
      await this.inventoryService.applyMovement({
        tenantId: tid,
        locationId: transitLocId,
        variantId: item.variant_id,
        quantityDelta: Number(item.quantity),
        eventKey: `transfer-transit-in:${transfer.id}:${idx}`,
        reason: 'inward',
      });
      await db
        .from('stock_reservations')
        .delete()
        .eq('tenant_id', tid)
        .eq('location_id', transfer.source_id)
        .eq('variant_id', item.variant_id);
    }

    return unwrapSupabase(
      await db.from('stock_transfers').update({ status: 'in_transit' }).eq('tenant_id', tid).eq('id', transferId).select().single(),
      'Mark transfer in transit',
    );
  }

  @Post(':id/receive')
  @RequirePermissions('inventory.transfers:approve', 'inventory.transfers:receive_stock')
  @ApiOperation({ summary: 'Receive full or partial stock transfer at destination store' })
  async receive(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') transferId: string,
    @Body(new ZodValidationPipe(ReceiveTransferSchema)) body: z.infer<typeof ReceiveTransferSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const transfer = unwrapSupabase(
      await db
        .from('stock_transfers')
        .select('*, stock_transfers_items(*), transfer_receipts(*, transfer_receipt_items(*))')
        .eq('tenant_id', tid)
        .eq('id', transferId)
        .single(),
      'Lookup stock transfer',
    );
    if (transfer.status === 'received' || transfer.status === 'cancelled' || transfer.status === 'rejected') {
      throw new ConflictException(`Transfer already ${transfer.status}; duplicate receiving blocked`);
    }
    resolveLocationAccess(user, transfer.destination_id as string);

    const orderedByVariant: Record<string, number> = {};
    for (const line of (transfer.stock_transfers_items ?? []) as Array<{ variant_id: string; quantity: number }>) {
      orderedByVariant[line.variant_id] = (orderedByVariant[line.variant_id] ?? 0) + Number(line.quantity);
    }
    const alreadyReceivedByVariant: Record<string, number> = {};
    for (const rec of (transfer.transfer_receipts ?? []) as Array<{ transfer_receipt_items?: Array<{ variant_id: string; quantity: number }> }>) {
      for (const ri of rec.transfer_receipt_items ?? []) {
        alreadyReceivedByVariant[ri.variant_id] = (alreadyReceivedByVariant[ri.variant_id] ?? 0) + Number(ri.quantity);
      }
    }
    const receivingByVariant: Record<string, number> = {};
    for (const item of body.items) {
      receivingByVariant[item.variantId] = (receivingByVariant[item.variantId] ?? 0) + item.quantity;
    }

    const progress = evaluateTransferReceiving({
      orderedByVariant,
      alreadyReceivedByVariant,
      receivingByVariant,
    });

    const transitLocId = await this.ensureTransitLocation(tid);
    const receipt = unwrapSupabase(
      await db
        .from('transfer_receipts')
        .insert({
          tenant_id: tid,
          transfer_id: transferId,
          document_no: body.documentNo,
          status: 'posted',
        })
        .select()
        .single(),
      'Create transfer receipt',
    );

    await db.from('transfer_receipt_items').insert(
      body.items.map((i) => ({
        tenant_id: tid,
        receipt_id: receipt.id,
        variant_id: i.variantId,
        quantity: i.quantity,
      })),
    );

    for (const [idx, item] of body.items.entries()) {
      await this.inventoryService.applyMovement({
        tenantId: tid,
        locationId: transitLocId,
        variantId: item.variantId,
        quantityDelta: -item.quantity,
        eventKey: `transfer-transit-out:${receipt.id}:${idx}`,
        reason: 'outward',
        allowNegative: true,
      });
      await this.inventoryService.applyMovement({
        tenantId: tid,
        locationId: transfer.destination_id as string,
        variantId: item.variantId,
        quantityDelta: item.quantity,
        eventKey: `transfer-in:${receipt.id}:${idx}`,
        reason: 'transfer_in',
      });
    }

    await db
      .from('stock_transfers')
      .update({ status: progress.nextStatus })
      .eq('tenant_id', tid)
      .eq('id', transferId);

    return { receipt, nextStatus: progress.nextStatus, remainingByVariant: progress.remainingByVariant };
  }
}

@Module({
  imports: [InventoryModule],
  controllers: [StockTransferController],
})
export class StockTransferModule {}
