import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { getPaymentProviderAdapter } from '@multi-store-retail-erp/payment-engine';
import type { AuthenticatedContext, PaymentExecutionMode, PaymentProviderCode } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const RefundSchema = z.object({
  transactionId: z.string().uuid(),
  amountMinor: z.number().int().positive(),
});

@ApiTags('Payment Refunds')
@ApiBearerAuth()
@Controller('refunds')
export class RefundsController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get()
  @RequirePermissions('payments.transactions:view', 'payments.refunds:create')
  @ApiOperation({ summary: 'List payment refunds' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin.from('payment_refunds').select('*').eq('tenant_id', tid),
      'List payment refunds',
    );
  }

  @Post()
  @RequirePermissions('payments.refunds:create', 'pos.returns:refund')
  @ApiOperation({ summary: 'Initiate payment refund via provider adapter' })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(RefundSchema)) body: z.infer<typeof RefundSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const tx = unwrapSupabase(
      await db
        .from('payment_transactions')
        .select('id, external_ref, amount_minor, payment_providers(code)')
        .eq('tenant_id', tid)
        .eq('id', body.transactionId)
        .single(),
      'Lookup transaction for refund',
    );
    const providerCode = ((tx.payment_providers as unknown as { code?: string } | null)?.code ??
      'razorpay') as PaymentProviderCode;
    const adapter = getPaymentProviderAdapter(providerCode);
    const mode = (process.env.PAYMENT_MODE as PaymentExecutionMode) || 'MOCK';
    const result = await adapter.refundTransaction({
      transactionRef: tx.external_ref as string,
      amountMinor: body.amountMinor,
      mode,
    });

    return unwrapSupabase(
      await db
        .from('payment_refunds')
        .insert({
          tenant_id: tid,
          transaction_id: body.transactionId,
          amount_minor: body.amountMinor,
          status: result.status,
        })
        .select()
        .single(),
      'Record payment refund',
    );
  }
}

@Module({ controllers: [RefundsController] })
export class RefundsModule {}
