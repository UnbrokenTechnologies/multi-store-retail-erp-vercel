import { Body, Controller, ForbiddenException, Get, Module, Param, Patch, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { DEFAULT_ROLE_PERMISSIONS, validateRoleAssignmentScope } from '@multi-store-retail-erp/rbac';
import type { AuthenticatedContext, DefaultRoleName } from '@multi-store-retail-erp/types';
import { CreateRoleSchema } from '@multi-store-retail-erp/validation';
import { z } from 'zod';
import { AppCacheService } from '../../common/app-cache.service';
import { CurrentUser } from '../../common/current-user.decorator';
import { RequirePermissions } from '../../common/permissions.decorator';
import { SupabaseService } from '../../common/supabase.service';
import { resolveTenantId, unwrapSupabase } from '../../common/tenant-db.helper';
import { ZodValidationPipe } from '../../common/zod-validation.pipe';

const UpdateRolePermsSchema = z.object({
  permissionCodes: z.array(z.string().min(2)).min(1),
});

@ApiTags('Roles')
@ApiBearerAuth()
@Controller('roles')
export class RolesController {
  constructor(
    private readonly supabaseService: SupabaseService,
    private readonly cache: AppCacheService,
  ) {}

  private async ensureDefaultRolesSeeded(tid: string): Promise<void> {
    await this.cache.getOrLoad(`roles:seeded:${tid}`, 600_000, async () => {
      const db = this.supabaseService.admin;
      const existingRoles = unwrapSupabase(
        await db.from('roles').select('id, name').eq('tenant_id', tid),
        'Check seeded roles',
      );
      const existingNames = new Set(existingRoles.map((r) => r.name as string));
      const missingEntries = (
        Object.entries(DEFAULT_ROLE_PERMISSIONS) as Array<[DefaultRoleName, string[]]>
      ).filter(([name]) => !existingNames.has(name));

      if (missingEntries.length === 0) {
        return true;
      }

      const insertedRoles = unwrapSupabase(
        await db
          .from('roles')
          .insert(missingEntries.map(([name]) => ({ tenant_id: tid, name })))
          .select('id, name'),
        'Seed default company roles',
      );

      const allMissingPermCodes = Array.from(
        new Set(missingEntries.flatMap(([, codes]) => codes)),
      );
      if (allMissingPermCodes.length > 0) {
        const permIdByCode = await this.ensurePermissionsExist(tid, allMissingPermCodes);
        const roleByName = new Map(insertedRoles.map((r) => [r.name as string, r.id as string]));
        const rpRows: Array<{ tenant_id: string; role_id: string; permission_id: string }> = [];
        for (const [roleName, codes] of missingEntries) {
          const rid = roleByName.get(roleName);
          if (!rid) continue;
          for (const code of codes) {
            const pid = permIdByCode.get(code);
            if (pid) rpRows.push({ tenant_id: tid, role_id: rid, permission_id: pid });
          }
        }
        if (rpRows.length > 0) {
          await db.from('role_permissions').insert(rpRows);
        }
      }
      return true;
    });
  }

  @Get()
  @RequirePermissions('company.roles:view', 'company.employees:view')
  @ApiOperation({ summary: 'List roles and mapped permissions' })
  async list(@CurrentUser() user: AuthenticatedContext) {
    const tid = resolveTenantId(user);
    return this.cache.getOrLoad(`roles:${tid}`, 30_000, async () => {
      await this.ensureDefaultRolesSeeded(tid);
      const db = this.supabaseService.admin;
      const [rolesRes, rpRes, permsRes] = await Promise.all([
        db.from('roles').select('id, name, created_at').eq('tenant_id', tid),
        db.from('role_permissions').select('role_id, permission_id').eq('tenant_id', tid),
        db.from('permissions').select('id, code').eq('tenant_id', tid),
      ]);

      const roles = unwrapSupabase(rolesRes, 'List roles');
      const permById = new Map((permsRes.data ?? []).map((p) => [p.id as string, p.code as string]));
      const codesByRole = new Map<string, string[]>();
      for (const rp of rpRes.data ?? []) {
        const code = permById.get(rp.permission_id as string);
        if (!code || code.startsWith('platform.') || code.startsWith('reports.saas')) continue;
        const list = codesByRole.get(rp.role_id as string) ?? [];
        list.push(code);
        codesByRole.set(rp.role_id as string, list);
      }

      return roles
        .filter((r) => r.name !== 'SaaS Super Admin')
        .map((r) => {
          const dbCodes = codesByRole.get(r.id as string) ?? [];
          const defaultCodes = DEFAULT_ROLE_PERMISSIONS[r.name as DefaultRoleName] ?? [];
          return {
            ...r,
            permissionCodes: dbCodes.length > 0 ? dbCodes : defaultCodes,
          };
        })
        .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    });
  }

  @Post()
  @RequirePermissions('company.roles:create')
  @ApiOperation({ summary: 'Create a custom role within actor permission scope' })
  async create(
    @CurrentUser() user: AuthenticatedContext,
    @Body(new ZodValidationPipe(CreateRoleSchema)) body: z.infer<typeof CreateRoleSchema>,
  ) {
    const tid = resolveTenantId(user);
    if (
      body.name === 'SaaS Super Admin' ||
      body.name === 'Company Owner' ||
      body.name === 'Company Administrator'
    ) {
      throw new ForbiddenException('Cannot create or overwrite protected system role');
    }

    try {
      validateRoleAssignmentScope(
        user.permissions,
        body.permissionCodes,
        user.roles.includes('Company Owner'),
      );
    } catch (err) {
      throw new ForbiddenException(err instanceof Error ? err.message : 'Invalid role permissions');
    }

    const db = this.supabaseService.admin;
    const role = unwrapSupabase(
      await db.from('roles').insert({ tenant_id: tid, name: body.name }).select().single(),
      'Create role',
    );

    await this.syncRolePermissions(tid, role.id as string, body.permissionCodes);
    this.cache.invalidate(`roles:${tid}`);
    this.cache.invalidate(`tenant:rbac:${tid}`);
    this.cache.invalidatePrefix(`auth:ctx:${tid}:`);
    return { ...role, permissionCodes: body.permissionCodes };
  }

  @Patch(':id/permissions')
  @RequirePermissions('company.roles:edit')
  @ApiOperation({ summary: 'Update permission matrix for a custom role' })
  async updatePermissions(
    @CurrentUser() user: AuthenticatedContext,
    @Param('id') roleId: string,
    @Body(new ZodValidationPipe(UpdateRolePermsSchema))
    body: z.infer<typeof UpdateRolePermsSchema>,
  ) {
    const tid = resolveTenantId(user);
    const db = this.supabaseService.admin;
    const role = unwrapSupabase(
      await db.from('roles').select('id, name').eq('tenant_id', tid).eq('id', roleId).single(),
      'Lookup role',
    );
    if (role.name === 'Company Owner') {
      throw new ForbiddenException('Company Owner permissions cannot be restricted');
    }
    try {
      validateRoleAssignmentScope(
        user.permissions,
        body.permissionCodes,
        user.roles.includes('Company Owner'),
      );
    } catch (err) {
      throw new ForbiddenException(err instanceof Error ? err.message : 'Invalid role permissions');
    }

    await db.from('role_permissions').delete().eq('tenant_id', tid).eq('role_id', roleId);
    await this.syncRolePermissions(tid, roleId, body.permissionCodes);
    this.cache.invalidate(`roles:${tid}`);
    this.cache.invalidate(`tenant:rbac:${tid}`);
    this.cache.invalidatePrefix(`auth:ctx:${tid}:`);
    return { id: roleId, name: role.name, permissionCodes: body.permissionCodes };
  }

  private async ensurePermissionsExist(tid: string, permissionCodes: string[]): Promise<Map<string, string>> {
    const db = this.supabaseService.admin;
    const existingPerms = unwrapSupabase(
      await db.from('permissions').select('id, code').eq('tenant_id', tid),
      'Lookup permissions',
    );
    const existingByCode = new Map(existingPerms.map((p) => [p.code as string, p.id as string]));
    const missingCodes = [...new Set(permissionCodes)].filter((c) => !existingByCode.has(c));

    if (missingCodes.length > 0) {
      const inserted = unwrapSupabase(
        await db
          .from('permissions')
          .insert(missingCodes.map((code) => ({ tenant_id: tid, code })))
          .select('id, code'),
        'Insert missing permissions',
      );
      for (const p of inserted) existingByCode.set(p.code as string, p.id as string);
    }
    return existingByCode;
  }

  private async syncRolePermissions(tid: string, roleId: string, permissionCodes: string[]) {
    const existingByCode = await this.ensurePermissionsExist(tid, permissionCodes);
    await this.supabaseService.admin.from('role_permissions').insert(
      permissionCodes.map((code) => ({
        tenant_id: tid,
        role_id: roleId,
        permission_id: existingByCode.get(code),
      })),
    );
  }
}

@Module({ controllers: [RolesController] })
export class RolesModule {}
