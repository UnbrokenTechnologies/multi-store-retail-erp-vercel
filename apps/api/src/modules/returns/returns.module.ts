import { BadRequestException, Body, Controller, Get, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { CreateReturnSchema } from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { MaintenanceService } from '../../common/maintenance.service';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveLocationAccess, resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { InventoryModule, InventoryService } from '../inventory/inventory.module';

@ApiTags('Sales Returns & Credit Notes')
@ApiBearerAuth()
@Controller('returns')
export class ReturnsController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly inventoryService: InventoryService,
    private readonly maintenanceService: MaintenanceService,
  ) {}

  @Get()
  @RequirePermissions('pos.returns:view')
  @ApiOperation({ summary: 'List sales returns and credit notes' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('sales_returns')
        .select('*, sales_return_items(*), credit_notes(*)')
        .eq('tenant_id', tid)
        .order('created_at', { ascending: false }),
      'List sales returns',
    );
  }

  @Post()
  @RequirePermissions('pos.returns:create')
  @ApiOperation({ summary: 'Process partial or full sales return with quantity validation and stock restoration' })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreateReturnSchema)) body: z.infer<typeof CreateReturnSchema>,
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.locationId);
    await this.maintenanceService.assertWritable({ tenantId: tid, locationId: body.locationId, operation: 'sales_return' });
    const db = this.supabaseService.admin;

    const invoiceItems = unwrapSupabase(
      await db
        .from('sales_invoice_items')
        .select('id, variant_id, quantity, unit_price_minor, discount_minor, tax_minor')
        .eq('tenant_id', tid)
        .eq('invoice_id', body.invoiceId),
      'Fetch original invoice items',
    );

    const priorReturns = unwrapSupabase(
      await db
        .from('sales_return_items')
        .select('invoice_item_id, quantity')
        .eq('tenant_id', tid)
        .in(
          'invoice_item_id',
          invoiceItems.map((i) => i.id as string),
        ),
      'Fetch prior returned quantities',
    );

    const returnedMap = new Map<string, number>();
    for (const r of priorReturns) {
      const k = r.invoice_item_id as string;
      returnedMap.set(k, (returnedMap.get(k) ?? 0) + Number(r.quantity));
    }

    const itemMap = new Map(invoiceItems.map((i) => [i.id as string, i]));
    let totalReturnMinor = 0;

    const preparedLines = body.items.map((reqItem) => {
      const orig = itemMap.get(reqItem.invoiceItemId);
      if (!orig) throw new BadRequestException(`Invoice item ${reqItem.invoiceItemId} not found`);
      const alreadyReturned = returnedMap.get(reqItem.invoiceItemId) ?? 0;
      const remainingQty = Number(orig.quantity) - alreadyReturned;
      if (reqItem.quantity > remainingQty) {
        throw new BadRequestException(
          `Cannot return ${reqItem.quantity}; only ${remainingQty} remaining on original invoice item`,
        );
      }
      const perUnitMinor = Math.round(
        (Number(orig.unit_price_minor) * Number(orig.quantity) -
          Number(orig.discount_minor) +
          Number(orig.tax_minor)) /
          Number(orig.quantity),
      );
      const lineAmountMinor = Math.round(perUnitMinor * reqItem.quantity);
      totalReturnMinor += lineAmountMinor;
      return {
        invoiceItemId: reqItem.invoiceItemId,
        variantId: orig.variant_id as string,
        quantity: reqItem.quantity,
        amountMinor: lineAmountMinor,
        damaged: reqItem.damaged,
      };
    });

    const ret = unwrapSupabase(
      await db
        .from('sales_returns')
        .insert({
          tenant_id: tid,
          invoice_id: body.invoiceId,
          document_no: `RET-${Date.now().toString(36).toUpperCase()}`,
          status: 'approved',
        })
        .select()
        .single(),
      'Create sales return',
    );

    await db.from('sales_return_items').insert(
      preparedLines.map((l) => ({
        tenant_id: tid,
        return_id: ret.id,
        invoice_item_id: l.invoiceItemId,
        quantity: l.quantity,
        amount_minor: l.amountMinor,
      })),
    );

    for (const [idx, line] of preparedLines.entries()) {
      if (!line.damaged) {
        await this.inventoryService.applyMovement({
          tenantId: tid,
          locationId: body.locationId,
          variantId: line.variantId,
          quantityDelta: line.quantity,
          eventKey: `return:${ret.id}:${idx}`,
          reason: 'sale_return',
        });
      }
    }

    if (body.refundMode === 'credit_note') {
      await db.from('credit_notes').insert({
        tenant_id: tid,
        return_id: ret.id,
        amount_minor: totalReturnMinor,
      });
    }

    return { returnId: ret.id, documentNo: ret.document_no, totalReturnMinor, refundMode: body.refundMode };
  }
}

@Module({ imports: [InventoryModule], controllers: [ReturnsController] })
export class ReturnsModule {}
