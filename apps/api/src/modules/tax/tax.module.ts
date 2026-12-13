import { Body, Controller, Get, Module, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { calculateGstBreakdown, INDIAN_GST_SLABS, isInterstateSupply } from '@multi-store-retail-erp/tax-engine';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const CreateTaxRateSchema = z.object({
  name: z.string().min(1).max(60),
  rate: z.number().min(0).max(100),
});

const PreviewTaxSchema = z.object({
  amountMinor: z.number().int().min(0),
  ratePercent: z.number().min(0).max(100),
  taxInclusive: z.boolean().default(true),
  sellerStateCode: z.string().length(2).default('27'),
  placeOfSupplyStateCode: z.string().length(2).optional(),
  exempt: z.boolean().default(false),
});

@ApiTags('Indian GST & Tax')
@ApiBearerAuth()
@Controller('tax')
export class TaxController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get('rates')
  @RequirePermissions('catalog.products:view', 'pos.billing:view', 'company.profile:view')
  @ApiOperation({ summary: 'List configured GST tax rates and standard Indian slabs' })
  async listRates(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const rates = unwrapSupabase(
      await this.supabaseService.admin.from('tax_rates').select('*').eq('tenant_id', tid).order('rate'),
      'List tax rates',
    );
    return { slabs: INDIAN_GST_SLABS, rates };
  }

  @Post('rates')
  @RequirePermissions('company.profile:manage_settings', 'catalog.products:create')
  @ApiOperation({ summary: 'Create a GST tax rate slab' })
  async createRate(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreateTaxRateSchema)) body: z.infer<typeof CreateTaxRateSchema>,
  ) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('tax_rates')
        .insert({ tenant_id: tid, name: body.name, rate: body.rate })
        .select()
        .single(),
      'Create tax rate',
    );
  }

  @Post('preview')
  @RequirePermissions('pos.billing:view')
  @ApiOperation({ summary: 'Preview CGST/SGST/IGST breakdown in exact minor units' })
  preview(@Body(new ZodValidationPipe(PreviewTaxSchema)) body: z.infer<typeof PreviewTaxSchema>) {
    return calculateGstBreakdown({
      amountMinor: body.amountMinor,
      ratePercent: body.ratePercent,
      taxInclusive: body.taxInclusive,
      isInterstate: isInterstateSupply(body.sellerStateCode, body.placeOfSupplyStateCode),
      exempt: body.exempt,
    });
  }
}

@Module({ controllers: [TaxController] })
export class TaxModule {}
