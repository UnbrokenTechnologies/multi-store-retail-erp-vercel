import { Body, Controller, Get, Module, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { isCompanyWideRole } from '@multi-store-retail-erp/rbac';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { CreateRegisterSchema } from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { AppCacheService } from '../../common/app-cache.service';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveLocationAccess, resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const UpdateRegisterMetaSchema = z.object({
  name: z.string().max(80).optional(),
  assignedEmployeeId: z.string().uuid().nullable().optional(),
  printerConfig: z.record(z.unknown()).optional(),
  edcTerminalId: z.string().uuid().nullable().optional(),
  active: z.boolean().optional(),
});

@ApiTags('Billing Counters (Registers)')
@ApiBearerAuth()
@Controller('registers')
export class RegistersController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly cache: AppCacheService,
  ) {}

  @Get()
  @RequirePermissions('company.locations:view', 'company.registers:view', 'pos.billing:view')
  @ApiOperation({ summary: 'List billing counters with printer/EDC/cashier metadata' })
  async list(@CurrentUser() user: AuthenticatedContext, @Query('locationId') locationId?: string) {
    const tid = resolveTenantId(user);
    if (locationId) {
      resolveLocationAccess(user, locationId);
    }

    const enriched = await this.cache.getOrLoad(`registers:${tid}`, 30_000, async () => {
      const db = this.supabaseService.admin;
      const [regsRes, metaRes, seqRes] = await Promise.all([
        db.from('registers').select('*').eq('tenant_id', tid).order('created_at', { ascending: true }),
        db.from('settings').select('value').eq('tenant_id', tid).eq('key', 'register.metadata').maybeSingle(),
        db.from('document_sequences').select('*').eq('tenant_id', tid),
      ]);

      const regs = unwrapSupabase(regsRes, 'List registers');
      const metaMap = (metaRes.data?.value ?? {}) as Record<string, Record<string, unknown>>;
      const seqMap = new Map<string, Array<{ document_type: string; next_value: number }>>();
      for (const seq of seqRes.data ?? []) {
        const rid = seq.register_id as string;
        const list = seqMap.get(rid) ?? [];
        list.push({ document_type: seq.document_type as string, next_value: Number(seq.next_value) });
        seqMap.set(rid, list);
      }

      return regs.map((r) => ({
        ...r,
        metadata: metaMap[r.id as string] ?? { active: true },
        sequences: seqMap.get(r.id as string) ?? [],
      }));
    });

    return enriched.filter((r) => {
      if (locationId && r.location_id !== locationId) return false;
      return isCompanyWideRole(user) || user.locationIds.includes(r.location_id as string);
    });
  }

  @Post()
  @RequirePermissions('company.locations:create', 'company.registers:create')
  @ApiOperation({ summary: 'Create a billing counter register and initialize invoice sequence' })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreateRegisterSchema)) body: z.infer<typeof CreateRegisterSchema>,
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.locationId);
    const db = this.supabaseService.admin;

    const reg = unwrapSupabase(
      await db
        .from('registers')
        .insert({ tenant_id: tid, location_id: body.locationId, code: body.code })
        .select()
        .single(),
      'Create register',
    );

    await db.from('document_sequences').upsert(
      { tenant_id: tid, register_id: reg.id, document_type: 'sales_invoice', next_value: 1 },
      { onConflict: 'tenant_id,register_id,document_type' },
    );

    if (body.name || body.assignedEmployeeId || body.printerConfig) {
      const metaRes = await db
        .from('settings')
        .select('value')
        .eq('tenant_id', tid)
        .eq('key', 'register.metadata')
        .maybeSingle();
      const metaMap = { ...((metaRes.data?.value ?? {}) as Record<string, unknown>) };
      metaMap[reg.id as string] = {
        name: body.name ?? body.code,
        assignedEmployeeId: body.assignedEmployeeId ?? null,
        printerConfig: body.printerConfig ?? { paperFormat: '80mm' },
        active: true,
      };
      await db
        .from('settings')
        .upsert({ tenant_id: tid, key: 'register.metadata', value: metaMap }, { onConflict: 'tenant_id,key' });
    }

    this.cache.invalidate(`registers:${tid}`);
    this.cache.invalidate(`tenant:topology:${tid}`);
    this.cache.invalidatePrefix(`auth:ctx:${tid}:`);
    return reg;
  }

  @Patch(':id')
  @RequirePermissions('company.registers:edit', 'company.locations:edit')
  @ApiOperation({ summary: 'Update billing counter cashier, printer, EDC, or active state' })
  async update(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body(new ZodValidationPipe(UpdateRegisterMetaSchema))
    body: z.infer<typeof UpdateRegisterMetaSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const reg = unwrapSupabase(
      await db.from('registers').select('*').eq('tenant_id', tid).eq('id', id).single(),
      'Lookup register',
    );
    resolveLocationAccess(user, reg.location_id as string);

    const metaRes = await db
      .from('settings')
      .select('value')
      .eq('tenant_id', tid)
      .eq('key', 'register.metadata')
      .maybeSingle();
    const metaMap = { ...((metaRes.data?.value ?? {}) as Record<string, Record<string, unknown>>) };
    metaMap[id] = { ...(metaMap[id] ?? {}), ...body };

    await db
      .from('settings')
      .upsert({ tenant_id: tid, key: 'register.metadata', value: metaMap }, { onConflict: 'tenant_id,key' });

    this.cache.invalidate(`registers:${tid}`);
    return { ...reg, metadata: metaMap[id] };
  }
}

@Module({ controllers: [RegistersController] })
export class RegistersModule {}
