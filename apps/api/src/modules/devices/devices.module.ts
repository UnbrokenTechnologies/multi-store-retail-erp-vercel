import { Body, Controller, Get, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { z } from 'zod';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveLocationAccess, resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const RegisterDeviceSchema = z.object({
  registerId: z.string().uuid(),
  deviceKey: z.string().min(6).max(120),
  name: z.string().max(80).optional(),
  deviceType: z.enum(['desktop_pos', 'web_pos', 'tablet_pos', 'audit_handheld']).default('desktop_pos'),
  offlineStockCap: z.number().positive().default(100),
});

@ApiTags('Devices')
@ApiBearerAuth()
@Controller('devices')
export class DevicesController {
  constructor(private readonly supabaseService: SupabaseService) {}

  @Get()
  @RequirePermissions('company.devices:view', 'sync.offline:create')
  @ApiOperation({ summary: 'List registered POS and audit devices' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const [devRes, metaRes] = await Promise.all([
      db.from('devices').select('*').eq('tenant_id', tid),
      db.from('settings').select('value').eq('tenant_id', tid).eq('key', 'device.metadata').maybeSingle(),
    ]);
    const devices = unwrapSupabase(devRes, 'List devices');
    const metaMap = (metaRes.data?.value ?? {}) as Record<string, Record<string, unknown>>;
    return devices.map((d) => ({
      ...d,
      metadata: metaMap[d.id as string] ?? { deviceType: 'desktop_pos', offlineStockCap: 100 },
    }));
  }

  @Post()
  @RequirePermissions('company.devices:create')
  @ApiOperation({ summary: 'Register a POS terminal bound to a billing counter' })
  async register(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(RegisterDeviceSchema)) body: z.infer<typeof RegisterDeviceSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const reg = unwrapSupabase(
      await db.from('registers').select('id, location_id').eq('tenant_id', tid).eq('id', body.registerId).single(),
      'Lookup register',
    );
    resolveLocationAccess(user, reg.location_id as string);

    const device = unwrapSupabase(
      await db
        .from('devices')
        .insert({
          tenant_id: tid,
          register_id: body.registerId,
          device_key: body.deviceKey,
          active: true,
        })
        .select()
        .single(),
      'Register device',
    );

    const metaRes = await db
      .from('settings')
      .select('value')
      .eq('tenant_id', tid)
      .eq('key', 'device.metadata')
      .maybeSingle();
    const metaMap = { ...((metaRes.data?.value ?? {}) as Record<string, unknown>) };
    metaMap[device.id as string] = {
      name: body.name ?? body.deviceKey,
      deviceType: body.deviceType,
      offlineStockCap: body.offlineStockCap,
      locationId: reg.location_id,
    };
    await db
      .from('settings')
      .upsert({ tenant_id: tid, key: 'device.metadata', value: metaMap }, { onConflict: 'tenant_id,key' });

    return { ...device, metadata: metaMap[device.id as string] };
  }

  @Post('offline-session')
  @RequirePermissions('sync.offline:create')
  @ApiOperation({ summary: 'Issue a bounded offline POS session without privileged Supabase keys' })
  async issueOfflineSession(
    @CurrentUser() user: AuthenticatedContext,
    @Body() body: { deviceId: string; locationId: string },
  ) {
    const tid = resolveTenantId(user);
    resolveLocationAccess(user, body.locationId);
    const device = unwrapSupabase(
      await this.supabaseService.admin
        .from('devices')
        .select('id, active, register_id')
        .eq('tenant_id', tid)
        .eq('id', body.deviceId)
        .single(),
      'Verify device',
    );
    if (!device.active) {
      throw new Error('Device is deactivated');
    }

    const ttlHours = Number(process.env.OFFLINE_SESSION_TTL_HOURS || 12);
    const issuedAt = Date.now();
    const expiresAt = issuedAt + ttlHours * 3600_000;

    return {
      deviceId: device.id,
      registerId: device.register_id,
      employeeId: user.employeeId,
      companyId: user.companyId,
      locationId: body.locationId,
      issuedAt,
      expiresAt,
      offlineCashOnly: true,
    };
  }

  @Patch(':id/status')
  @RequirePermissions('company.devices:edit')
  @ApiOperation({ summary: 'Enable or revoke a POS device' })
  async setStatus(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') id: string,
    @Body() body: { active: boolean },
  ) {
    const tid = resolveTenantId(user);
    return unwrapSupabase(
      await this.supabaseService.admin
        .from('devices')
        .update({ active: Boolean(body.active) })
        .eq('tenant_id', tid)
        .eq('id', id)
        .select()
        .single(),
      'Update device status',
    );
  }
}

@Module({ controllers: [DevicesController] })
export class DevicesModule {}
