import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { evaluatePromotions, type CartEvaluationContext, type PromotionRule } from '@multi-store-retail-erp/promotion-engine';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const OfferSchema = z.object({
  name: z.string().min(2).max(120),
  rules: z.record(z.unknown()),
  couponCode: z.string().min(3).max(40).optional(),
  startsAt: z.string().datetime().optional(),
  endsAt: z.string().datetime().optional(),
  active: z.boolean().default(true),
});

@ApiTags('Promotions & Coupons')
@ApiBearerAuth()
@Controller('promotions')
export class PromotionsController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get('offers')
  @RequirePermissions('promotions.offers:view', 'pos.billing:view')
  @ApiOperation({ summary: 'List promotional offers and coupons' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin.from('offers').select('*, coupons(*)').eq('tenant_id', tid),
      'List offers',
    );
  }

  @Post('offers')
  @RequirePermissions('promotions.offers:create')
  @ApiOperation({ summary: 'Create promotional offer and optional coupon code' })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(OfferSchema)) body: z.infer<typeof OfferSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const offer = unwrapSupabase(
      await db
        .from('offers')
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
      'Create offer',
    );
    if (body.couponCode) {
      await db.from('coupons').insert({
        tenant_id: tid,
        offer_id: offer.id,
        code: body.couponCode.trim().toUpperCase(),
        active: body.active,
      });
    }
    return offer;
  }

  @Post('evaluate')
  @RequirePermissions('pos.billing:view')
  @ApiOperation({ summary: 'Evaluate eligible offers and coupon codes server-side for a cart' })
  async evaluate(@CurrentUser() user: AuthenticatedContext, @Body() ctx: CartEvaluationContext) {
    const tid = resolveTenantId(user);
    const offers = unwrapSupabase(
      await this.supabaseService.admin.from('offers').select('*, coupons(code, active)').eq('tenant_id', tid).eq('active', true),
      'Fetch active offers',
    );
    const rules: PromotionRule[] = offers.map((o) => {
      const r = (o.rules ?? {}) as Partial<PromotionRule>;
      const coupons = (o.coupons ?? []) as Array<{ code: string; active: boolean }>;
      return {
        id: o.id as string,
        name: o.name as string,
        kind: r.kind ?? 'percentage',
        active: Boolean(o.active),
        priority: r.priority ?? 10,
        stackable: r.stackable ?? false,
        startsAt: o.starts_at as string | null,
        endsAt: o.ends_at as string | null,
        couponCode: coupons[0]?.code ?? null,
        percentOff: r.percentOff,
        fixedAmountMinor: r.fixedAmountMinor,
        buyQty: r.buyQty,
        getQty: r.getQty,
        minQty: r.minQty,
        minCartMinor: r.minCartMinor,
        maxDiscountMinor: r.maxDiscountMinor,
        locationIds: r.locationIds,
        productIds: r.productIds,
        categoryIds: r.categoryIds,
        brandIds: r.brandIds,
      };
    });

    return evaluatePromotions(rules, ctx);
  }
}

@Module({ controllers: [PromotionsController] })
export class PromotionsModule {}
