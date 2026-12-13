import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const LinkExchangeSchema = z.object({
  returnId: z.string().uuid(),
  newInvoiceId: z.string().uuid(),
});

@ApiTags('Exchanges')
@ApiBearerAuth()
@Controller('exchanges')
export class ExchangesController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get()
  @RequirePermissions('pos.exchanges:view')
  @ApiOperation({ summary: 'List product exchanges linked to returns and replacement invoices' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin.from('exchanges').select('*').eq('tenant_id', tid),
      'List exchanges',
    );
  }

  @Post()
  @RequirePermissions('pos.exchanges:create')
  @ApiOperation({ summary: 'Link a sales return with a replacement invoice and compute net difference' })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(LinkExchangeSchema)) body: z.infer<typeof LinkExchangeSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const [retItemsRes, newInvRes] = await Promise.all([
      db.from('sales_return_items').select('amount_minor').eq('tenant_id', tid).eq('return_id', body.returnId),
      db.from('sales_invoices').select('total_minor').eq('tenant_id', tid).eq('id', body.newInvoiceId).single(),
    ]);
    const returnedCreditMinor = (retItemsRes.data ?? []).reduce((s, i) => s + Number(i.amount_minor), 0);
    const newInvoiceMinor = Number(newInvRes.data?.total_minor ?? 0);

    const exchange = unwrapSupabase(
      await db
        .from('exchanges')
        .insert({
          tenant_id: tid,
          return_id: body.returnId,
          new_invoice_id: body.newInvoiceId,
          status: 'completed',
        })
        .select()
        .single(),
      'Create exchange',
    );

    return {
      ...exchange,
      returnedCreditMinor,
      newInvoiceMinor,
      netDifferenceMinor: newInvoiceMinor - returnedCreditMinor,
    };
  }
}

@Module({ controllers: [ExchangesController] })
export class ExchangesModule {}
