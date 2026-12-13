import { BadRequestException, Body, Controller, Get, Module, Param, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import {
  getPaymentProviderAdapter,
  SUPPORTED_PAYMENT_PROVIDERS,
  type MockScenario,
} from '@multi-store-retail-erp/payment-engine';
import type { AuthenticatedContext, PaymentExecutionMode, PaymentProviderCode } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const CreatePaymentOrderSchema = z.object({
  invoiceId: z.string().uuid(),
  method: z.enum(['cash', 'upi', 'debit_card', 'credit_card', 'wallet', 'bank_transfer']),
  provider: z.enum(['razorpay', 'phonepe', 'paytm', 'pinelabs', 'worldline', 'cashfree', 'bharatpe']).optional(),
  amountMinor: z.number().int().positive(),
  idempotencyKey: z.string().min(8),
  terminalRef: z.string().optional(),
  registerId: z.string().uuid().optional(),
  mockScenario: z.enum(['success', 'failed', 'pending', 'timeout']).default('success'),
});

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('payments')
export class PaymentsController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get('providers')
  @RequirePermissions('payments.transactions:view', 'pos.billing:view')
  @ApiOperation({ summary: 'List supported payment providers and configured modes' })
  async providers(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const configured = await this.supabaseService.admin
      .from('payment_providers')
      .select('*')
      .eq('tenant_id', tid);
    return {
      supported: SUPPORTED_PAYMENT_PROVIDERS,
      tenantProviders: configured.data ?? [],
    };
  }

  @Post('orders')
  @RequirePermissions('pos.billing:create', 'payments.transactions:create')
  @ApiOperation({ summary: 'Create an idempotent payment order (Cash, Dynamic UPI QR, or EDC Terminal)' })
  async createOrder(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreatePaymentOrderSchema))
    body: z.infer<typeof CreatePaymentOrderSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;

    const { data: existing } = await db
      .from('payment_orders')
      .select('*')
      .eq('tenant_id', tid)
      .eq('idempotency_key', body.idempotencyKey)
      .maybeSingle();

    if (existing) {
      return { duplicate: true, order: existing };
    }

    const order = unwrapSupabase(
      await db
        .from('payment_orders')
        .insert({
          tenant_id: tid,
          invoice_id: body.invoiceId,
          amount_minor: body.amountMinor,
          method: body.method,
          status: body.method === 'cash' ? 'paid' : 'pending',
          idempotency_key: body.idempotencyKey,
        })
        .select()
        .single(),
      'Create payment order',
    );

    if (!body.provider || body.method === 'cash') {
      return { duplicate: false, order };
    }

    const adapter = getPaymentProviderAdapter(body.provider as PaymentProviderCode);
    const mode = (process.env.PAYMENT_MODE as PaymentExecutionMode) || 'MOCK';

    const { data: providerRow } = await db
      .from('payment_providers')
      .select('id, mock_mode')
      .eq('tenant_id', tid)
      .eq('code', body.provider)
      .maybeSingle();

    if (body.method === 'upi') {
      const qr = await adapter.createDynamicUpiQr({
        orderId: order.id as string,
        amountMinor: body.amountMinor,
        mode,
      });
      return { duplicate: false, order, upiQr: qr };
    }

    if ((body.method === 'debit_card' || body.method === 'credit_card') && body.terminalRef) {
      const edc = await adapter.chargeEdcTerminal({
        terminalRef: body.terminalRef,
        registerId: body.registerId ?? order.id,
        provider: body.provider,
        amountMinor: body.amountMinor,
        idempotencyKey: body.idempotencyKey,
        mode,
        scenario: body.mockScenario as MockScenario,
      });

      if (providerRow) {
        await db.from('payment_transactions').insert({
          tenant_id: tid,
          order_id: order.id,
          provider_id: providerRow.id,
          amount_minor: body.amountMinor,
          status: edc.status,
          external_ref: edc.externalRef,
          verified_at: edc.authorized ? new Date().toISOString() : null,
        });
      }

      await db
        .from('payment_orders')
        .update({ status: edc.status })
        .eq('tenant_id', tid)
        .eq('id', order.id);

      return { duplicate: false, order: { ...order, status: edc.status }, edc };
    }

    throw new BadRequestException('Card terminal charge requires terminalRef');
  }

  @Get('orders/:id')
  @RequirePermissions('payments.transactions:view')
  @ApiOperation({ summary: 'Poll payment order and transaction status' })
  async getOrder(@CurrentUser() user: AuthenticatedContext, @Param('id') id: string) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('payment_orders')
        .select('*, payment_transactions(*)')
        .eq('tenant_id', tid)
        .eq('id', id)
        .single(),
      'Get payment order',
    );
  }
}

@Module({ controllers: [PaymentsController] })
export class PaymentsModule {}
