import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const ReconcileSchema = z.object({
  transactionId: z.string().uuid(),
  amountMinor: z.number().int().min(0),
  status: z.enum(['matched', 'mismatch', 'settled']).default('matched'),
});

@ApiTags('Payment Reconciliation & Settlements')
@ApiBearerAuth()
@Controller('reconciliation')
export class ReconciliationController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get()
  @RequirePermissions('payments.reconciliation:view')
  @ApiOperation({ summary: 'List payment reconciliations, settlements, and disputes' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const [reconciliations, settlements, disputes] = await Promise.all([
      db.from('payment_reconciliations').select('*').eq('tenant_id', tid),
      db.from('payment_settlements').select('*').eq('tenant_id', tid),
      db.from('payment_disputes').select('*').eq('tenant_id', tid),
    ]);
    return {
      reconciliations: unwrapSupabase(reconciliations, 'List reconciliations'),
      settlements: unwrapSupabase(settlements, 'List settlements'),
      disputes: unwrapSupabase(disputes, 'List disputes'),
    };
  }

  @Post()
  @RequirePermissions('payments.reconciliation:approve')
  @ApiOperation({ summary: 'Record a verified payment reconciliation entry' })
  async record(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(ReconcileSchema)) body: z.infer<typeof ReconcileSchema>,
  ) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('payment_reconciliations')
        .insert({
          tenant_id: tid,
          transaction_id: body.transactionId,
          amount_minor: body.amountMinor,
          status: body.status,
        })
        .select()
        .single(),
      'Create reconciliation record',
    );
  }
}

@Module({ controllers: [ReconciliationController] })
export class ReconciliationModule {}
