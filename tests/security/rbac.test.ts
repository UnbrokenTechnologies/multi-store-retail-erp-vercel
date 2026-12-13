import { describe, expect, it } from 'vitest';
import {
  assertLocationAccess,
  assertPermission,
  assertRegisterAccess,
  assertSingleCompanyScope,
  AuthorizationError,
  DEFAULT_ROLE_PERMISSIONS,
  resolveAllowedApps,
  validateRoleAssignmentScope,
} from '../../packages/rbac/src/index';
import type { AuthenticatedContext } from '../../packages/types/src/index';

const cashierCtx: AuthenticatedContext = {
  userId: 'u1',
  email: 'cashier@company.local',
  employeeId: 'e1',
  employeeName: 'Store A Cashier',
  employeeCode: 'CSH01',
  companyId: '0aaae443-d9a8-4fe2-8887-96b88e633790',
  companyName: 'UBT',
  roles: ['Cashier'],
  permissions: DEFAULT_ROLE_PERMISSIONS.Cashier,
  locationIds: ['store-a'],
  storeIds: ['s-a'],
  warehouseIds: [],
  registerIds: ['reg-a1'],
  allowedApps: ['retail-pos'],
};

describe('Single-Company RBAC & Store/Counter Guards', () => {
  it('enforces single-company scope and rejects foreign company IDs', () => {
    expect(
      assertSingleCompanyScope(cashierCtx, '0aaae443-d9a8-4fe2-8887-96b88e633790'),
    ).toBe('0aaae443-d9a8-4fe2-8887-96b88e633790');
    expect(() => assertSingleCompanyScope(cashierCtx, '11111111-1111-4111-8111-111111111111')).toThrow(
      AuthorizationError,
    );
  });

  it('blocks unauthorized store, billing counter, and price-override access', () => {
    expect(() => assertLocationAccess(cashierCtx, 'store-a')).not.toThrow();
    expect(() => assertLocationAccess(cashierCtx, 'store-b')).toThrow(AuthorizationError);

    expect(() => assertRegisterAccess(cashierCtx, 'reg-a1')).not.toThrow();
    expect(() => assertRegisterAccess(cashierCtx, 'reg-b1')).toThrow(AuthorizationError);

    expect(() => assertPermission(cashierCtx, 'pos.billing:create')).not.toThrow();
    expect(() => assertPermission(cashierCtx, 'pos.billing:override_price')).toThrow(AuthorizationError);
    expect(() => assertPermission(cashierCtx, 'pos.billing:apply_discount')).toThrow(AuthorizationError);
    expect(() => assertPermission(cashierCtx, 'inventory.adjustments:approve')).toThrow(AuthorizationError);
  });

  it('prevents privilege escalation and legacy SaaS permissions in custom roles', () => {
    expect(() =>
      validateRoleAssignmentScope(
        DEFAULT_ROLE_PERMISSIONS['Company Administrator'],
        ['platform.tenants:view'],
        false,
      ),
    ).toThrow(AuthorizationError);

    expect(() =>
      validateRoleAssignmentScope(
        DEFAULT_ROLE_PERMISSIONS['Store Manager'],
        ['company.profile:manage_settings'],
        false,
      ),
    ).toThrow(AuthorizationError);
  });

  it('never exposes super-admin in allowed apps', () => {
    const apps = resolveAllowedApps({
      roles: ['Company Owner'],
      permissions: DEFAULT_ROLE_PERMISSIONS['Company Owner'],
    });
    expect(apps).toEqual(['retail-pos', 'back-office', 'stock-audit', 'company-admin']);
  });

  it('enforces granular backup and disaster recovery RBAC isolation across roles', () => {
    // Cashier cannot view/download backups or request/execute central recovery
    expect(() => assertPermission(cashierCtx, 'backup.download')).toThrow(AuthorizationError);
    expect(() => assertPermission(cashierCtx, 'recovery.full_database')).toThrow(AuthorizationError);
    expect(() => assertPermission(cashierCtx, 'maintenance.manage')).toThrow(AuthorizationError);

    // Store Manager can only request store-level recovery and view status, never full_database execute or download
    const storeManagerCtx: AuthenticatedContext = {
      ...cashierCtx,
      roles: ['Store Manager'],
      permissions: DEFAULT_ROLE_PERMISSIONS['Store Manager'],
    };
    expect(() => assertPermission(storeManagerCtx, 'recovery.store')).not.toThrow();
    expect(() => assertPermission(storeManagerCtx, 'recovery.full_database')).toThrow(AuthorizationError);
    expect(() => assertPermission(storeManagerCtx, 'backup.download')).toThrow(AuthorizationError);

    // Company Administrator has DR permissions
    const adminCtx: AuthenticatedContext = {
      ...cashierCtx,
      roles: ['Company Administrator'],
      permissions: DEFAULT_ROLE_PERMISSIONS['Company Administrator'],
      allowedApps: ['company-admin', 'back-office', 'retail-pos', 'stock-audit'],
    };
    expect(() => assertPermission(adminCtx, 'backup.create')).not.toThrow();
    expect(() => assertPermission(adminCtx, 'recovery.preview')).not.toThrow();
    expect(() => assertPermission(adminCtx, 'maintenance.manage')).not.toThrow();
  });
});
