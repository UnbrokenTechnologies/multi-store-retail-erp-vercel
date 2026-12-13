import { Body, Controller, Headers, Module, Param, Post, Req, UnauthorizedException } from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import type { RawBodyRequest } from '@nestjs/common';
import type { Request } from 'express';
import { getPaymentProviderAdapter } from '@multi-store-retail-erp/payment-engine';
import type { PaymentProviderCode } from '@multi-store-retail-erp/types';
import { Public } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';

@ApiTags('Payment Webhooks')
@Controller('webhooks/payments')
export class WebhooksController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Public()
  @Post(':tenantId/:provider')
  @ApiOperation({ summary: 'Receive and verify signed payment provider webhook with replay protection' })
  async handle(
    @Param('tenantId') tenantId: string,
    @Param('provider') providerCode: PaymentProviderCode,
    @Headers('x-webhook-signature') signature: string | undefined,
    @Req() req: RawBodyRequest<Request>,
    @Body() body: { eventRef: string; orderId?: string; status?: string; amountMinor?: number },
  ) {
    const adapter = getPaymentProviderAdapter(providerCode);
    const secret = process.env[`${providerCode.toUpperCase()}_WEBHOOK_SECRET`] || 'mock-webhook-secret';
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(body);
    const verified = adapter.verifyWebhookSignature(rawBody, signature ?? '', secret);

    if (!verified) {
      throw new UnauthorizedException('Invalid webhook signature');
    }

    const db = this.supabaseService.admin;
    const { data: providerRow } = await db
      .from('payment_providers')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('code', providerCode)
      .maybeSingle();

    if (!providerRow) {
      throw new UnauthorizedException('Unknown tenant payment provider');
    }

    // Replay protection via unique(tenant_id, provider_id, event_ref)
    const { data: existing } = await db
      .from('payment_webhooks')
      .select('id')
      .eq('tenant_id', tenantId)
      .eq('provider_id', providerRow.id)
      .eq('event_ref', body.eventRef)
      .maybeSingle();

    if (existing) {
      return { ok: true, duplicate: true, eventRef: body.eventRef };
    }

    await db.from('payment_webhooks').insert({
      tenant_id: tenantId,
      provider_id: providerRow.id,
      event_ref: body.eventRef,
      payload: body,
      verified: true,
    });

    if (body.orderId && body.status === 'paid') {
      await db
        .from('payment_orders')
        .update({ status: 'paid' })
        .eq('tenant_id', tenantId)
        .eq('id', body.orderId);
    }

    return { ok: true, duplicate: false, verified: true, eventRef: body.eventRef };
  }
}

@Module({ controllers: [WebhooksController] })
export class WebhooksModule {}
