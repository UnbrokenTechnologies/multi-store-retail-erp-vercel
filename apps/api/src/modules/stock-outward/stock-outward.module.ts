import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveLocationAccess, resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';
import { InventoryModule, InventoryService } from '../inventory/inventory.module';

const StockOutwardSchema = z.object({
  documentNo: z.string().min(2),
  locationId: z.string().uuid(),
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

@ApiTags('Stock Outward')
@ApiBearerAuth()
@Controller('stock-outward')
export class StockOutwardController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly inventoryService: InventoryService,
  ) {}

  @Get()
  @RequirePermissions('inventory.stock:view')
  @ApiOperation({ summary: 'List stock outward documents' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin.from('stock_outward').select('*, stock_outward_items(*)').eq('tenant_id', tid),
      'List stock outward',
    );
  }

  @Post()
  @RequirePermissions('inventory.stock:create')
  @ApiOperation({ summary: 'Create and post stock outward document' })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(StockOutwardSchema)) body: z.infer<typeof StockOutwardSchema>,
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.locationId);
    const db = this.supabaseService.admin;
    const doc = unwrapSupabase(
      await db
        .from('stock_outward')
        .insert({ tenant_id: tid, document_no: body.documentNo, location_id: body.locationId, status: 'posted' })
        .select()
        .single(),
      'Create stock outward',
    );
    await db.from('stock_outward_items').insert(
      body.items.map((i) => ({
        tenant_id: tid,
        document_id: doc.id,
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
        eventKey: `outward:${doc.id}:${idx}`,
        reason: 'outward',
      });
    }
    return doc;
  }
}

@Module({ imports: [InventoryModule], controllers: [StockOutwardController] })
export class StockOutwardModule {}
