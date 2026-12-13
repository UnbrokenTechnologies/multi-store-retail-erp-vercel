import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { buildAuthenticatedContext } from '@multi-store-retail-erp/auth';
import { COMPANY_WIDE_ROLES, DEFAULT_ROLE_PERMISSIONS } from '@multi-store-retail-erp/rbac';
import { AppCacheService } from './app-cache.service';
import { IS_PUBLIC_KEY } from './permissions.decorator';
import { SingleCompanyService } from './single-company.service';
import { SupabaseService } from './supabase.service';
import { bindInternalTenant } from './tenant-db.helper';

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly supabaseService: SupabaseService,
    private readonly singleCompanyService: SingleCompanyService,
    private readonly cache: AppCacheService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const req = context.switchToHttp().getRequest<{
      headers: Record<string, string | undefined>;
      user?: unknown;
      accessToken?: string;
    }>();

    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    if (!token) {
      throw new UnauthorizedException('Missing Bearer token');
    }

    if (!this.supabaseService.isConfigured) {
      throw new UnauthorizedException('Supabase authentication is not configured');
    }

    let userId: string;
    let email = '';
    try {
      const claims = await this.supabaseService.tokenVerifier.verifyAccessToken(token);
      userId = claims.sub;
      email = claims.email ?? '';
    } catch {
      throw new UnauthorizedException('Invalid or expired access token');
    }

    const binding = await this.singleCompanyService.getBinding();
    const tenantId = binding.internalTenantId;
    const authCtx = await this.cache.getOrLoad(
      `auth:ctx:${tenantId}:${userId}`,
      30_000,
      async () => {
        const db = this.supabaseService.admin;

        const { data: emp, error: empErr } = await db
          .from('employees')
          .select('id, tenant_id, name, employee_code, active')
          .eq('tenant_id', tenantId)
          .eq('user_id', userId)
          .eq('active', true)
          .maybeSingle();

        if (empErr) {
          throw new UnauthorizedException('Failed to resolve employee identity');
        }
        if (!emp) {
          throw new ForbiddenException('Active company employee profile required');
        }

        const [{ data: empRoles }, { data: empLocs }, tenantRbac, tenantTopology] = await Promise.all([
          db.from('employee_roles').select('role_id').eq('tenant_id', tenantId).eq('employee_id', emp.id),
          db.from('employee_locations').select('location_id').eq('tenant_id', tenantId).eq('employee_id', emp.id),
          this.cache.getOrLoad(`tenant:rbac:${tenantId}`, 120_000, async () => {
            const [rolesRes, rpRes, permsRes] = await Promise.all([
              db.from('roles').select('id, name').eq('tenant_id', tenantId),
              db.from('role_permissions').select('role_id, permission_id').eq('tenant_id', tenantId),
              db.from('permissions').select('id, code').eq('tenant_id', tenantId),
            ]);
            const permCodeById = new Map<string, string>();
            for (const p of permsRes.data ?? []) {
              const code = p.code as string;
              if (!code.startsWith('platform.') && !code.startsWith('reports.saas')) {
                permCodeById.set(p.id as string, code);
              }
            }
            const roleNameById = new Map<string, string>(
              (rolesRes.data ?? []).map((r) => [r.id as string, r.name as string]),
            );
            const codesByRoleId = new Map<string, string[]>();
            for (const rp of rpRes.data ?? []) {
              const code = permCodeById.get(rp.permission_id as string);
              if (!code) continue;
              const list = codesByRoleId.get(rp.role_id as string) ?? [];
              list.push(code);
              codesByRoleId.set(rp.role_id as string, list);
            }
            return { roleNameById, codesByRoleId };
          }),
          this.cache.getOrLoad(`tenant:topology:${tenantId}`, 60_000, async () => {
            const [locsRes, storesRes, whRes, regsRes] = await Promise.all([
              db.from('locations').select('id').eq('tenant_id', tenantId),
              db
                .from('stores')
                .select('id, location_id')
                .eq('tenant_id', tenantId)
                .eq('company_id', binding.companyId),
              db
                .from('warehouses')
                .select('id, location_id')
                .eq('tenant_id', tenantId)
                .eq('company_id', binding.companyId),
              db.from('registers').select('id, location_id').eq('tenant_id', tenantId),
            ]);
            return {
              allLocationIds: (locsRes.data ?? []).map((l) => l.id as string),
              stores: (storesRes.data ?? []) as Array<{ id: string; location_id: string }>,
              warehouses: (whRes.data ?? []) as Array<{ id: string; location_id: string }>,
              registers: (regsRes.data ?? []) as Array<{ id: string; location_id: string }>,
            };
          }),
        ]);

        const roleIds = (empRoles ?? []).map((r) => r.role_id as string);
        let locationIds = (empLocs ?? []).map((l) => l.location_id as string);

        const roleNames = roleIds
          .map((rid) => tenantRbac.roleNameById.get(rid))
          .filter((name): name is string => Boolean(name));

        let permissionCodes = [
          ...new Set(roleIds.flatMap((rid) => tenantRbac.codesByRoleId.get(rid) ?? [])),
        ];

        const defaultPermissionCodes = roleNames.flatMap(
          (roleName) =>
            DEFAULT_ROLE_PERMISSIONS[roleName as keyof typeof DEFAULT_ROLE_PERMISSIONS] ?? [],
        );
        if (defaultPermissionCodes.length > 0) {
          permissionCodes = [...new Set([...permissionCodes, ...defaultPermissionCodes])];
        }

        const isCompanyWide = roleNames.some((r) => COMPANY_WIDE_ROLES.has(r));
        if (isCompanyWide) {
          locationIds = [...new Set([...locationIds, ...tenantTopology.allLocationIds])];
        }

        const allowedLocSet = new Set(locationIds);
        const storeIds = tenantTopology.stores
          .filter((s) => allowedLocSet.has(s.location_id))
          .map((s) => s.id);
        const warehouseIds = tenantTopology.warehouses
          .filter((w) => allowedLocSet.has(w.location_id))
          .map((w) => w.id);
        const registerIds = tenantTopology.registers
          .filter((r) => allowedLocSet.has(r.location_id))
          .map((r) => r.id);

        const built = buildAuthenticatedContext({
          userId,
          email,
          employeeId: emp.id as string,
          employeeName: emp.name as string,
          employeeCode: emp.employee_code as string,
          companyId: binding.companyId,
          companyName: binding.companyName,
          roles: roleNames,
          permissions: permissionCodes,
          locationIds,
          storeIds,
          warehouseIds,
          registerIds,
        });
        bindInternalTenant(built, tenantId);
        return built;
      },
    );

    req.accessToken = token;
    req.user = authCtx;
    return true;
  }
}
