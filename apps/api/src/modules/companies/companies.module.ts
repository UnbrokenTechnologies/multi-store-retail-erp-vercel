import { Body, Controller, ForbiddenException, Get, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { UpdateCompanyProfileSchema } from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { AppCacheService } from '../../common/app-cache.service';
import { Public, RequirePermissions } from '../../common/permissions.decorator';
import { SingleCompanyService } from '../../common/single-company.service';
import { SupabaseService } from '../../common/supabase.service';
import { resolveCompanyId, resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const GstRegSchema = z.object({
  gstin: z.string().min(15).max(15),
  stateCode: z.string().length(2),
  legalName: z.string().min(2).max(160),
  isPrimary: z.boolean().default(false),
});

@ApiTags('Company')
@ApiBearerAuth()
@Controller('companies')
export class CompaniesController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly singleCompanyService: SingleCompanyService,
    private readonly cache: AppCacheService,
  ) {}

  @Public()
  @Get('public-branding')
  @ApiOperation({ summary: 'Get safe single-company branding (name, logo, favicon) for sign-in screens' })
  async getPublicBranding() {
    if (!this.supabaseService.isConfigured) {
      return { name: null, logoUrl: null, faviconUrl: null };
    }
    try {
      const binding = await this.singleCompanyService.getBinding();
      return await this.cache.getOrLoad(`companies:public-branding:${binding.internalTenantId}`, 60_000, async () => {
        const db = this.supabaseService.admin;
        const [compRes, profileRes] = await Promise.all([
          db
            .from('companies')
            .select('name')
            .eq('tenant_id', binding.internalTenantId)
            .eq('id', binding.companyId)
            .maybeSingle(),
          db
            .from('settings')
            .select('value')
            .eq('tenant_id', binding.internalTenantId)
            .eq('key', 'company.profile')
            .maybeSingle(),
        ]);
        const extended = (profileRes.data?.value ?? {}) as Record<string, unknown>;
        return {
          name: (compRes.data?.name as string | undefined) ?? binding.companyName ?? null,
          logoUrl: (extended.logoUrl as string | null) ?? null,
          faviconUrl: (extended.faviconUrl as string | null) ?? null,
        };
      });
    } catch {
      return { name: null, logoUrl: null, faviconUrl: null };
    }
  }

  @Get('branding')
  @ApiOperation({ summary: 'Get active single-company branding (name, logo, favicon) for workspace shells' })
  async getBranding(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const cid = resolveCompanyId(user);
    return this.cache.getOrLoad(`companies:branding:${tid}`, 30_000, async () => {
      const db = this.supabaseService.admin;
      const [compRes, profileRes] = await Promise.all([
        db.from('companies').select('id, name, gstin').eq('tenant_id', tid).eq('id', cid).single(),
        db.from('settings').select('value').eq('tenant_id', tid).eq('key', 'company.profile').maybeSingle(),
      ]);
      const company = compRes.data;
      const extended = (profileRes.data?.value ?? {}) as Record<string, unknown>;
      const invoiceSettings = (extended.invoiceSettings ?? {}) as { showLogoOnInvoice?: boolean };
      return {
        id: company?.id ?? cid,
        name: company?.name ?? user.companyName,
        legalName: (extended.legalName as string | null) ?? null,
        gstin: (company?.gstin as string | null) ?? null,
        pan: (extended.pan as string | null) ?? null,
        cin: (extended.cin as string | null) ?? null,
        logoUrl: (extended.logoUrl as string | null) ?? null,
        faviconUrl: (extended.faviconUrl as string | null) ?? null,
        address: (extended.address as string | null) ?? null,
        city: (extended.city as string | null) ?? null,
        stateName: (extended.stateName as string | null) ?? null,
        pincode: (extended.pincode as string | null) ?? null,
        country: (extended.country as string | null) ?? null,
        phone: (extended.phone as string | null) ?? null,
        email: (extended.email as string | null) ?? null,
        website: (extended.website as string | null) ?? null,
        stateCode: (extended.stateCode as string) ?? '27',
        currency: (extended.currency as string) ?? 'INR',
        invoicePrefix: (extended.invoicePrefix as string | null) ?? null,
        invoiceFooterNote: (extended.invoiceFooterNote as string | null) ?? null,
        termsAndConditions: (extended.termsAndConditions as string | null) ?? null,
        showLogoOnInvoice: invoiceSettings.showLogoOnInvoice !== false,
      };
    });
  }

  @Get()
  @RequirePermissions('company.profile:view')
  @ApiOperation({ summary: 'Get the single company profile and extended configuration' })
  async getSingleCompany(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const cid = resolveCompanyId(user);
    return this.cache.getOrLoad(`companies:${tid}`, 30_000, async () => {
      const db = this.supabaseService.admin;

      const [compRes, profileRes, gstRes] = await Promise.all([
        db.from('companies').select('id, name, gstin, created_at').eq('tenant_id', tid).eq('id', cid).single(),
        db.from('settings').select('value').eq('tenant_id', tid).eq('key', 'company.profile').maybeSingle(),
        db
          .from('settings')
          .select('value')
          .eq('tenant_id', tid)
          .eq('key', 'company.gst_registrations')
          .maybeSingle(),
      ]);

      const company = unwrapSupabase(compRes, 'Get single company');
      const extended = (profileRes.data?.value ?? {}) as Record<string, unknown>;
      const gstRegistrations =
        ((gstRes.data?.value as { items?: unknown[] } | null)?.items ?? []) as unknown[];

      return [
        {
          ...company,
          legalName: extended.legalName ?? null,
          pan: extended.pan ?? null,
          cin: extended.cin ?? null,
          tan: extended.tan ?? null,
          udyamNumber: extended.udyamNumber ?? null,
          logoUrl: extended.logoUrl ?? null,
          faviconUrl: extended.faviconUrl ?? null,
          website: extended.website ?? null,
          address: extended.address ?? null,
          city: extended.city ?? null,
          stateName: extended.stateName ?? null,
          pincode: extended.pincode ?? null,
          country: extended.country ?? 'India',
          phone: extended.phone ?? null,
          email: extended.email ?? null,
          supportEmail: extended.supportEmail ?? null,
          supportPhone: extended.supportPhone ?? null,
          stateCode: extended.stateCode ?? '27',
          currency: extended.currency ?? 'INR',
          financialYearStartMonth: 4,
          invoicePrefix: extended.invoicePrefix ?? 'INV',
          invoiceFooterNote: extended.invoiceFooterNote ?? null,
          termsAndConditions: extended.termsAndConditions ?? null,
          businessVertical: extended.businessVertical ?? 'general_retail',
          bankDetails: extended.bankDetails ?? {
            bankName: '',
            accountName: '',
            accountNumber: '',
            ifsc: '',
            branch: '',
            upiId: '',
          },
          branding: extended.branding ?? {},
          taxSettings: extended.taxSettings ?? {
            gstEnabled: true,
            defaultPlaceOfSupply: '27',
            taxInclusiveDefault: true,
          },
          invoiceSettings: extended.invoiceSettings ?? {
            enableRoundOff: true,
            defaultPaperFormat: '80mm',
          },
          businessSettings: extended.businessSettings ?? {
            allowCrossStoreReturns: true,
            allowNegativeStock: false,
          },
          gstRegistrations,
        },
      ];
    });
  }

  @Post()
  @RequirePermissions('company.profile:create')
  @ApiOperation({ summary: 'Disabled: single-company ERP forbids creating additional companies' })
  createDisabled(): never {
    throw new ForbiddenException('Creating additional companies is disabled in Single-Company Retail ERP');
  }

  @Patch('profile')
  @RequirePermissions('company.profile:edit')
  @ApiOperation({ summary: 'Update single company profile, tax, invoice, and branding settings' })
  async updateProfile(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(UpdateCompanyProfileSchema))
    body: z.infer<typeof UpdateCompanyProfileSchema>,
  ) {
    return this.applyUpdate(user, resolveCompanyId(user), body);
  }

  @Patch(':id')
  @RequirePermissions('company.profile:edit')
  @ApiOperation({ summary: 'Update the single company profile by ID' })
  async updateById(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateCompanyProfileSchema))
    body: z.infer<typeof UpdateCompanyProfileSchema>,
  ) {
    const cid = resolveCompanyId(user, id);
    return this.applyUpdate(user, cid, body);
  }

  @Post('gst-registrations')
  @RequirePermissions('company.profile:edit')
  @ApiOperation({ summary: 'Add or update a GST registration for the single company' })
  async addGstRegistration(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(GstRegSchema)) body: z.infer<typeof GstRegSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const existing = await db
      .from('settings')
      .select('value')
      .eq('tenant_id', tid)
      .eq('key', 'company.gst_registrations')
      .maybeSingle();

    const currentItems =
      ((existing.data?.value as { items?: Array<z.infer<typeof GstRegSchema> & { id: string }> } | null)
        ?.items ?? []);
    const nextItems = [
      ...currentItems.filter((i) => i.gstin !== body.gstin.toUpperCase()),
      {
        id: `gst-${Date.now().toString(36)}`,
        ...body,
        gstin: body.gstin.toUpperCase(),
      },
    ];

    await db
      .from('settings')
      .upsert(
        { tenant_id: tid, key: 'company.gst_registrations', value: { items: nextItems } },
        { onConflict: 'tenant_id,key' },
      );

    return nextItems;
  }

  private async applyUpdate(
    user: AuthenticatedContext,
    companyId: string,
    body: z.infer<typeof UpdateCompanyProfileSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;

    if (body.name || body.gstin !== undefined) {
      unwrapSupabase(
        await db
          .from('companies')
          .update({
            ...(body.name ? { name: body.name } : {}),
            ...(body.gstin !== undefined ? { gstin: body.gstin } : {}),
          })
          .eq('tenant_id', tid)
          .eq('id', companyId)
          .select()
          .single(),
        'Update single company',
      );
      this.singleCompanyService.invalidateCache();
    }

    const existing = await db
      .from('settings')
      .select('value')
      .eq('tenant_id', tid)
      .eq('key', 'company.profile')
      .maybeSingle();

    const prev = (existing.data?.value ?? {}) as Record<string, unknown>;
    const merged = {
      ...prev,
      ...(body.legalName !== undefined ? { legalName: body.legalName } : {}),
      ...(body.pan !== undefined ? { pan: body.pan } : {}),
      ...(body.cin !== undefined ? { cin: body.cin } : {}),
      ...(body.tan !== undefined ? { tan: body.tan } : {}),
      ...(body.udyamNumber !== undefined ? { udyamNumber: body.udyamNumber } : {}),
      ...(body.logoUrl !== undefined ? { logoUrl: body.logoUrl } : {}),
      ...(body.faviconUrl !== undefined ? { faviconUrl: body.faviconUrl } : {}),
      ...(body.website !== undefined ? { website: body.website } : {}),
      ...(body.address !== undefined ? { address: body.address } : {}),
      ...(body.city !== undefined ? { city: body.city } : {}),
      ...(body.stateName !== undefined ? { stateName: body.stateName } : {}),
      ...(body.pincode !== undefined ? { pincode: body.pincode } : {}),
      ...(body.country !== undefined ? { country: body.country } : {}),
      ...(body.phone !== undefined ? { phone: body.phone } : {}),
      ...(body.email !== undefined ? { email: body.email || null } : {}),
      ...(body.supportEmail !== undefined ? { supportEmail: body.supportEmail || null } : {}),
      ...(body.supportPhone !== undefined ? { supportPhone: body.supportPhone } : {}),
      ...(body.stateCode !== undefined ? { stateCode: body.stateCode } : {}),
      ...(body.currency !== undefined ? { currency: body.currency } : {}),
      financialYearStartMonth: 4,
      ...(body.invoicePrefix !== undefined ? { invoicePrefix: body.invoicePrefix } : {}),
      ...(body.invoiceFooterNote !== undefined ? { invoiceFooterNote: body.invoiceFooterNote } : {}),
      ...(body.termsAndConditions !== undefined ? { termsAndConditions: body.termsAndConditions } : {}),
      ...(body.bankDetails !== undefined ? { bankDetails: body.bankDetails } : {}),
      ...(body.businessVertical !== undefined ? { businessVertical: body.businessVertical } : {}),
      ...(body.branding !== undefined ? { branding: body.branding } : {}),
      ...(body.taxSettings !== undefined ? { taxSettings: body.taxSettings } : {}),
      ...(body.invoiceSettings !== undefined ? { invoiceSettings: body.invoiceSettings } : {}),
      ...(body.businessSettings !== undefined ? { businessSettings: body.businessSettings } : {}),
    };

    await db
      .from('settings')
      .upsert({ tenant_id: tid, key: 'company.profile', value: merged }, { onConflict: 'tenant_id,key' });
    this.cache.invalidate(`companies:${tid}`);
    this.cache.invalidate(`companies:branding:${tid}`);
    this.cache.invalidate(`companies:public-branding:${tid}`);
    this.cache.invalidatePrefix(`auth:ctx:${tid}:`);

    if (user.employeeId) {
      await db.from('activity_logs').insert({
        tenant_id: tid,
        employee_id: user.employeeId,
        action: 'company:profile:update',
        details: { companyId, updatedFields: Object.keys(body) },
      });
    }

    return this.getSingleCompany(user);
  }
}

@Module({ controllers: [CompaniesController] })
export class CompaniesModule {}
