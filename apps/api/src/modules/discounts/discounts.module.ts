import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const DiscountSchema = z.object({
  name: z.string().min(2).max(120),
  rules: z.record(z.unknown()),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
  active: z.boolean().default(true),
});

@ApiTags('Discounts')
@ApiBearerAuth()
@Controller('discounts')
export class DiscountsController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get()
  @RequirePermissions('promotions.offers:view', 'pos.billing:view')
  @ApiOperation({ summary: 'List discount rules' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin.from('discounts').select('*').eq('tenant_id', tid),
      'List discounts',
    );
  }

  @Post()
  @RequirePermissions('promotions.offers:create')
  @ApiOperation({ summary: 'Create discount rule' })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(DiscountSchema)) body: z.infer<typeof DiscountSchema>,
  ) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('discounts')
        .insert({
          tenant_id: tid,
          name: body.name,
          rules: body.rules,
          starts_at: body.startsAt ?? null,
          ends_at: body.endsAt ?? null,
          active: body.active,
        })
        .select()
        .single(),
      'Create discount',
    );
  }
}

@Module({ controllers: [DiscountsController] })
export class DiscountsModule {}
