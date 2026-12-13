import { Body, Controller, Get, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { isCompanyWideRole } from '@multi-store-retail-erp/rbac';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { CreateStoreSchema, StoreProductOverrideSchema } from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { AppCacheService } from '../../common/app-cache.service';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import {
  resolveCompanyId,
  resolveLocationAccess,
  resolveTenantId,
  unwrapSupabase,
} from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const BranchSchema = z.object({
  name: z.string().min(2).max(120),
  code: z.string().min(2).max(32),
  region: z.string().max(80).optional(),
  stateCode: z.string().length(2).default('27'),
  address: z.string().max(300).optional(),
});

const UpdateStoreMetaSchema = z.object({
  name: z.string().min(2).max(120).optional(),
  branchId: z.string().uuid().nullable().optional(),
  address: z.string().max(400).nullable().optional(),
  phone: z.string().max(30).nullable().optional(),
  stateCode: z.string().length(2).optional(),
  gstin: z.string().max(15).nullable().optional(),
  managerEmployeeId: z.string().uuid().nullable().optional(),
  invoicePrefix: z.string().max(16).nullable().optional(),
  openingHours: z.string().max(80).nullable().optional(),
  active: z.boolean().optional(),
  hasStockroom: z.boolean().optional(),
});

@ApiTags('Stores & Branches')
@ApiBearerAuth()
@Controller('stores')
export class StoresController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly cache: AppCacheService,
  ) {}

  @Get()
  @RequirePermissions('company.locations:view', 'pos.billing:view', 'inventory.stock:view')
  @ApiOperation({ summary: 'List authorized stores for the single company' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const cid = resolveCompanyId(user);
    const enriched = await this.cache.getOrLoad(`stores:${tid}`, 30_000, async () => {
      const db = this.supabaseService.admin;
      const [storesRes, metaRes] = await Promise.all([
        db
          .from('stores')
          .select('id, code, location_id, company_id, created_at, locations(name, kind)')
          .eq('tenant_id', tid)
          .eq('company_id', cid)
          .order('created_at', { ascending: true }),
        db.from('settings').select('value').eq('tenant_id', tid).eq('key', 'store.metadata').maybeSingle(),
      ]);

      const stores = unwrapSupabase(storesRes, 'List stores');
      const metaMap = (metaRes.data?.value ?? {}) as Record<string, Record<string, unknown>>;
      return stores.map((s) => ({
        ...s,
        metadata: metaMap[s.id as string] ?? { active: true, stateCode: '27' },
      }));
    });

    if (isCompanyWideRole(user)) return enriched;
    return enriched.filter((s) => user.locationIds.includes(s.location_id as string));
  }

  @Post()
  @RequirePermissions('company.locations:create')
  @ApiOperation({ summary: 'Create a store, backing location, and optional store stockroom' })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreateStoreSchema)) body: z.infer<typeof CreateStoreSchema>,
  ) {
    const tid = resolveTenantId(user);
    const cid = resolveCompanyId(user);
    const db = this.supabaseService.admin;

    const loc = unwrapSupabase(
      await db.from('locations').insert({ tenant_id: tid, name: body.name, kind: 'store' }).select().single(),
      'Create store location',
    );
    const store = unwrapSupabase(
      await db
        .from('stores')
        .insert({
          tenant_id: tid,
          company_id: cid,
          location_id: loc.id,
          code: body.code,
        })
        .select()
        .single(),
      'Create store',
    );

    // Save extended store metadata in settings for 0001..0011 schema compatibility
    const metaRes = await db
      .from('settings')
      .select('value')
      .eq('tenant_id', tid)
      .eq('key', 'store.metadata')
      .maybeSingle();
    const metaMap = { ...((metaRes.data?.value ?? {}) as Record<string, unknown>) };
    metaMap[store.id as string] = {
      branchId: body.branchId ?? null,
      address: body.address ?? null,
      phone: body.phone ?? null,
      stateCode: body.stateCode,
      gstin: body.gstin ?? null,
      managerEmployeeId: body.managerEmployeeId ?? null,
      invoicePrefix: body.invoicePrefix ?? body.code,
      openingHours: body.openingHours ?? '09:00 - 21:00',
      hasStockroom: body.hasStockroom,
      active: true,
    };
    await db
      .from('settings')
      .upsert({ tenant_id: tid, key: 'store.metadata', value: metaMap }, { onConflict: 'tenant_id,key' });

    if (body.hasStockroom) {
      const srLoc = unwrapSupabase(
        await db
          .from('locations')
          .insert({ tenant_id: tid, name: `${body.name} Stockroom`, kind: 'warehouse' })
          .select()
          .single(),
        'Create store stockroom location',
      );
      await db.from('warehouses').insert({
        tenant_id: tid,
        company_id: cid,
        location_id: srLoc.id,
        code: `${body.code}-SR`,
      });
    }

    this.cache.invalidate(`stores:${tid}`);
    this.cache.invalidate(`warehouses:${tid}`);
    this.cache.invalidate(`tenant:topology:${tid}`);
    this.cache.invalidatePrefix(`auth:ctx:${tid}:`);
    return { ...store, locations: { name: loc.name, kind: loc.kind }, metadata: metaMap[store.id as string] };
  }

  @Patch(':id')
  @RequirePermissions('company.locations:edit')
  @ApiOperation({ summary: 'Update store configuration or activation status' })
  async update(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateStoreMetaSchema)) body: z.infer<typeof UpdateStoreMetaSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const store = unwrapSupabase(
      await db.from('stores').select('*').eq('tenant_id', tid).eq('id', id).single(),
      'Lookup store',
    );
    resolveLocationAccess(user, store.location_id as string);

    if (body.name) {
      await db
        .from('locations')
        .update({ name: body.name })
        .eq('tenant_id', tid)
        .eq('id', store.location_id);
    }

    const metaRes = await db
      .from('settings')
      .select('value')
      .eq('tenant_id', tid)
      .eq('key', 'store.metadata')
      .maybeSingle();
    const metaMap = { ...((metaRes.data?.value ?? {}) as Record<string, Record<string, unknown>>) };
    metaMap[id] = { ...(metaMap[id] ?? {}), ...body };

    await db
      .from('settings')
      .upsert({ tenant_id: tid, key: 'store.metadata', value: metaMap }, { onConflict: 'tenant_id,key' });

    this.cache.invalidate(`stores:${tid}`);
    return { ...store, metadata: metaMap[id] };
  }

  @Get('branches')
  @RequirePermissions('company.locations:view')
  @ApiOperation({ summary: 'List regional branches' })
  async listBranches(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const res = await this.supabaseService.admin
      .from('settings')
      .select('value')
      .eq('tenant_id', tid)
      .eq('key', 'company.branches')
      .maybeSingle();
    return ((res.data?.value as { items?: unknown[] } | null)?.items ?? []);
  }

  @Post('branches')
  @RequirePermissions('company.locations:create')
  @ApiOperation({ summary: 'Create a regional branch grouping' })
  async createBranch(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(BranchSchema)) body: z.infer<typeof BranchSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const res = await db
      .from('settings')
      .select('value')
      .eq('tenant_id', tid)
      .eq('key', 'company.branches')
      .maybeSingle();
    const items = ((res.data?.value as { items?: Array<Record<string, unknown>> } | null)?.items ?? []);
    const created = { id: crypto.randomUUID(), ...body, active: true, createdAt: new Date().toISOString() };
    const next = [...items, created];
    await db
      .from('settings')
      .upsert({ tenant_id: tid, key: 'company.branches', value: { items: next } }, { onConflict: 'tenant_id,key' });
    return created;
  }

  @Get(':locationId/catalog-overrides')
  @RequirePermissions('catalog.pricing:view', 'pos.billing:view')
  @ApiOperation({ summary: 'Get store-specific product availability and price overrides' })
  async getCatalogOverrides(
    @CurrentUser() user: AuthenticatedContext,
    @Param('locationId') locationId: string,
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, locationId);
    const res = await this.supabaseService.admin
      .from('settings')
      .select('value')
      .eq('tenant_id', tid)
      .eq('key', `store.overrides.${locationId}`)
      .maybeSingle();
    return (res.data?.value ?? {}) as Record<string, unknown>;
  }

  @Post(':locationId/catalog-overrides')
  @RequirePermissions('catalog.pricing:edit')
  @ApiOperation({ summary: 'Set store-specific product availability and selling price override' })
  async upsertCatalogOverride(
    @CurrentUser() user: AuthenticatedContext,
    @Param('locationId') locationId: string,
    @Body(new ZodValidationPipe(StoreProductOverrideSchema))
    body: z.infer<typeof StoreProductOverrideSchema>,
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, locationId);
    const db = this.supabaseService.admin;
    const key = `store.overrides.${locationId}`;
    const res = await db.from('settings').select('value').eq('tenant_id', tid).eq('key', key).maybeSingle();
    const map = { ...((res.data?.value ?? {}) as Record<string, unknown>) };
    map[body.variantId] = {
      available: body.available,
      sellingPriceMinor: body.sellingPriceMinor ?? null,
      mrpMinor: body.mrpMinor ?? null,
      minStock: body.minStock ?? null,
      reorderLevel: body.reorderLevel ?? null,
      updatedAt: new Date().toISOString(),
    };
    await db.from('settings').upsert({ tenant_id: tid, key, value: map }, { onConflict: 'tenant_id,key' });
    return map[body.variantId];
  }
}

@Module({ controllers: [StoresController] })
export class StoresModule {}
