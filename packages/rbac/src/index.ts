import type {
  AppCode,
  AuthenticatedContext,
  DefaultRoleName,
  PermissionAction,
} from '@multi-store-retail-erp/types';

export const PERMISSION_ACTIONS: PermissionAction[] = [
  'view',
  'create',
  'edit',
  'delete',
  'approve',
  'reject',
  'import',
  'export',
  'print',
  'cancel',
  'refund',
  'apply_discount',
  'override_price',
  'transfer_stock',
  'receive_stock',
  'adjust_stock',
  'manage_settings',
];

export const PERMISSION_MODULES = [
  'company.profile',
  'company.locations',
  'company.registers',
  'company.employees',
  'company.roles',
  'company.devices',
  'catalog.products',
  'catalog.pricing',
  'suppliers.profiles',
  'purchases.orders',
  'purchases.receipts',
  'inventory.stock',
  'inventory.transfers',
  'inventory.adjustments',
  'pos.billing',
  'pos.cash_register',
  'pos.returns',
  'pos.exchanges',
  'promotions.offers',
  'customers.loyalty',
  'payments.transactions',
  'payments.refunds',
  'payments.reconciliation',
  'audit.sessions',
  'audit.counts',
  'audit.approvals',
  'reports.pos',
  'reports.inventory',
  'reports.audit',
  'reports.company',
  'hr.attendance',
  'hr.leave',
  'hr.advances',
  'hr.payroll',
  'sync.offline',
] as const;

export type PermissionModule = (typeof PERMISSION_MODULES)[number];

export function makePermissionCode(module: PermissionModule, action: PermissionAction): string {
  return `${module}:${action}`;
}

export const BACKUP_RECOVERY_PERMISSION_CODES = [
  'backup.view',
  'backup.create',
  'backup.download',
  'backup.verify',
  'backup.configure',
  'backup.retention.manage',
  'backup.delete',
  'recovery.view',
  'recovery.preview',
  'recovery.request',
  'recovery.approve',
  'recovery.execute',
  'recovery.undo',
  'recovery.store',
  'recovery.transaction',
  'recovery.full_database',
  'recovery.audit.view',
  'maintenance.manage',
  'sync.quarantine.review',
] as const;

export const ALL_PERMISSION_CODES: string[] = [
  ...PERMISSION_MODULES.flatMap((mod) =>
    PERMISSION_ACTIONS.map((action) => makePermissionCode(mod, action)),
  ),
  ...BACKUP_RECOVERY_PERMISSION_CODES,
];

export const COMPANY_WIDE_ROLES: ReadonlySet<string> = new Set([
  'Company Owner',
  'Company Administrator',
]);

export const DEFAULT_ROLE_PERMISSIONS: Record<DefaultRoleName, string[]> = {
  'Company Owner': ALL_PERMISSION_CODES,
  'Company Administrator': ALL_PERMISSION_CODES,
  'Regional Manager': [
    'company.locations:view',
    'company.registers:view',
    'company.employees:view',
    'catalog.products:view',
    'catalog.pricing:view',
    'catalog.pricing:edit',
    'inventory.stock:view',
    'inventory.transfers:view',
    'inventory.transfers:create',
    'inventory.transfers:approve',
    'inventory.transfers:transfer_stock',
    'inventory.transfers:receive_stock',
    'inventory.adjustments:view',
    'inventory.adjustments:approve',
    'pos.billing:view',
    'pos.cash_register:view',
    'pos.cash_register:approve',
    'pos.returns:view',
    'pos.returns:approve',
    'promotions.offers:view',
    'promotions.offers:approve',
    'audit.sessions:view',
    'audit.approvals:view',
    'audit.approvals:approve',
    'audit.approvals:reject',
    'reports.pos:view',
    'reports.pos:export',
    'reports.inventory:view',
    'reports.inventory:export',
    'reports.audit:view',
    'reports.company:view',
    'reports.company:export',
    'hr.attendance:view',
    'hr.attendance:approve',
    'hr.leave:view',
    'hr.leave:approve',
    'hr.leave:reject',
    'hr.advances:view',
    'hr.advances:approve',
    'hr.advances:reject',
    'hr.payroll:view',
    'backup.view',
    'recovery.view',
    'recovery.preview',
    'recovery.request',
    'recovery.store',
    'recovery.audit.view',
    'sync.quarantine.review',
  ],
  'Store Manager': [
    'company.registers:view',
    'company.registers:edit',
    'company.employees:view',
    'catalog.products:view',
    'catalog.pricing:view',
    'pos.billing:view',
    'pos.billing:create',
    'pos.billing:cancel',
    'pos.billing:print',
    'pos.billing:apply_discount',
    'pos.billing:override_price',
    'pos.cash_register:view',
    'pos.cash_register:create',
    'pos.cash_register:approve',
    'pos.returns:view',
    'pos.returns:create',
    'pos.returns:approve',
    'pos.returns:refund',
    'pos.exchanges:view',
    'pos.exchanges:create',
    'pos.exchanges:approve',
    'customers.loyalty:view',
    'customers.loyalty:create',
    'customers.loyalty:edit',
    'inventory.stock:view',
    'inventory.transfers:view',
    'inventory.transfers:create',
    'inventory.transfers:approve',
    'inventory.transfers:transfer_stock',
    'inventory.transfers:receive_stock',
    'purchases.receipts:view',
    'purchases.receipts:create',
    'purchases.receipts:receive_stock',
    'audit.sessions:view',
    'audit.approvals:view',
    'audit.approvals:approve',
    'audit.approvals:reject',
    'reports.pos:view',
    'reports.pos:export',
    'reports.inventory:view',
    'payments.transactions:view',
    'payments.refunds:create',
    'sync.offline:view',
    'sync.offline:create',
    'sync.offline:approve',
    'hr.attendance:view',
    'hr.attendance:create',
    'hr.attendance:edit',
    'hr.attendance:approve',
    'hr.leave:view',
    'hr.leave:create',
    'hr.leave:approve',
    'hr.leave:reject',
    'hr.advances:view',
    'hr.advances:create',
    'hr.advances:approve',
    'hr.payroll:view',
    'backup.view',
    'recovery.view',
    'recovery.preview',
    'recovery.request',
    'recovery.store',
    'sync.quarantine.review',
  ],
  'Inventory Manager': [
    'catalog.products:view',
    'catalog.products:create',
    'catalog.products:edit',
    'catalog.products:import',
    'catalog.products:export',
    'catalog.pricing:view',
    'catalog.pricing:edit',
    'inventory.stock:view',
    'inventory.stock:create',
    'inventory.stock:adjust_stock',
    'inventory.transfers:view',
    'inventory.transfers:create',
    'inventory.transfers:approve',
    'inventory.transfers:transfer_stock',
    'inventory.transfers:receive_stock',
    'inventory.adjustments:view',
    'inventory.adjustments:create',
    'inventory.adjustments:approve',
    'inventory.adjustments:adjust_stock',
    'promotions.offers:view',
    'promotions.offers:create',
    'promotions.offers:edit',
    'reports.inventory:view',
    'reports.inventory:export',
  ],
  'Purchase Manager': [
    'suppliers.profiles:view',
    'suppliers.profiles:create',
    'suppliers.profiles:edit',
    'purchases.orders:view',
    'purchases.orders:create',
    'purchases.orders:edit',
    'purchases.orders:approve',
    'purchases.orders:reject',
    'purchases.receipts:view',
    'purchases.receipts:create',
    'purchases.receipts:receive_stock',
    'catalog.products:view',
    'inventory.stock:view',
    'reports.inventory:view',
    'reports.inventory:export',
  ],
  Accountant: [
    'reports.pos:view',
    'reports.pos:export',
    'reports.inventory:view',
    'reports.inventory:export',
    'reports.company:view',
    'reports.company:export',
    'payments.transactions:view',
    'payments.reconciliation:view',
    'payments.reconciliation:approve',
    'purchases.orders:view',
    'purchases.receipts:view',
    'suppliers.profiles:view',
    'customers.loyalty:view',
    'hr.attendance:view',
    'hr.leave:view',
    'hr.advances:view',
    'hr.advances:approve',
    'hr.advances:reject',
    'hr.payroll:view',
    'hr.payroll:create',
    'hr.payroll:approve',
    'hr.payroll:export',
    'hr.payroll:print',
  ],
  Cashier: [
    'pos.billing:view',
    'pos.billing:create',
    'pos.billing:print',
    'pos.cash_register:view',
    'pos.cash_register:create',
    'pos.returns:view',
    'pos.exchanges:view',
    'customers.loyalty:view',
    'customers.loyalty:create',
    'inventory.stock:view',
    'payments.transactions:view',
    'sync.offline:view',
    'sync.offline:create',
    'hr.attendance:view',
    'hr.leave:view',
    'hr.leave:create',
    'hr.advances:view',
    'hr.advances:create',
    'hr.payroll:view',
  ],
  'Stock Auditor': [
    'audit.sessions:view',
    'audit.sessions:create',
    'audit.counts:view',
    'audit.counts:create',
    'audit.counts:edit',
    'inventory.stock:view',
    'reports.audit:view',
    'reports.audit:export',
    'recovery.view',
    'recovery.audit.view',
  ],
  'Sales Executive': [
    'pos.billing:view',
    'pos.billing:create',
    'pos.billing:print',
    'customers.loyalty:view',
    'customers.loyalty:create',
    'inventory.stock:view',
  ],
  'Report Viewer': [
    'reports.pos:view',
    'reports.pos:export',
    'reports.inventory:view',
    'reports.inventory:export',
    'reports.audit:view',
    'reports.audit:export',
    'reports.company:view',
    'reports.company:export',
    'hr.attendance:view',
    'hr.attendance:approve',
    'hr.leave:view',
    'hr.leave:approve',
    'hr.leave:reject',
    'hr.advances:view',
    'hr.advances:approve',
    'hr.advances:reject',
    'hr.payroll:view',
  ],
  'Warehouse Manager': [
    'inventory.stock:view',
    'inventory.stock:create',
    'inventory.transfers:view',
    'inventory.transfers:create',
    'inventory.transfers:approve',
    'inventory.transfers:transfer_stock',
    'inventory.transfers:receive_stock',
    'purchases.receipts:view',
    'purchases.receipts:create',
    'purchases.receipts:receive_stock',
    'reports.inventory:view',
  ],
};

const APP_REQUIRED_PREFIXES: Record<AppCode, string[]> = {
  'retail-pos': ['pos.', 'customers.loyalty', 'payments.transactions'],
  'back-office': ['catalog.', 'suppliers.', 'purchases.', 'inventory.', 'promotions.', 'reports.inventory'],
  'stock-audit': ['audit.', 'reports.audit'],
  'company-admin': [
    'company.',
    'reports.company',
    'payments.reconciliation',
    'backup.',
    'recovery.',
    'maintenance.',
    'sync.quarantine',
  ],
};

export function resolveAllowedApps(ctx: Pick<AuthenticatedContext, 'roles' | 'permissions'>): AppCode[] {
  if (ctx.roles.some((r) => COMPANY_WIDE_ROLES.has(r))) {
    return ['retail-pos', 'back-office', 'stock-audit', 'company-admin'];
  }
  const apps: AppCode[] = [];
  for (const [app, prefixes] of Object.entries(APP_REQUIRED_PREFIXES) as [AppCode, string[]][]) {
    if (ctx.permissions.some((p) => prefixes.some((prefix) => p.startsWith(prefix)))) {
      apps.push(app);
    }
  }
  return apps;
}

export class AuthorizationError extends Error {
  readonly status = 403;
  constructor(message: string) {
    super(message);
    this.name = 'AuthorizationError';
  }
}

export function isCompanyWideRole(ctx: Pick<AuthenticatedContext, 'roles'>): boolean {
  return ctx.roles.some((r) => COMPANY_WIDE_ROLES.has(r));
}

export function assertPermission(ctx: AuthenticatedContext, requiredPermission: string): void {
  if (ctx.roles.includes('Company Owner')) return;
  if (!ctx.permissions.includes(requiredPermission)) {
    throw new AuthorizationError(`Missing required permission: ${requiredPermission}`);
  }
}

export function assertLocationAccess(ctx: AuthenticatedContext, locationId: string): void {
  if (isCompanyWideRole(ctx)) return;
  if (!ctx.locationIds.includes(locationId)) {
    throw new AuthorizationError(`Access denied for store/location ${locationId}`);
  }
}

export function assertRegisterAccess(ctx: AuthenticatedContext, registerId: string): void {
  if (isCompanyWideRole(ctx)) return;
  if (ctx.registerIds.length > 0 && !ctx.registerIds.includes(registerId)) {
    throw new AuthorizationError(`Access denied for billing counter ${registerId}`);
  }
}

export function assertSingleCompanyScope(
  ctx: Pick<AuthenticatedContext, 'companyId'>,
  requestedCompanyId?: string | null,
): string {
  if (!ctx.companyId) {
    throw new AuthorizationError('Single company context missing');
  }
  if (requestedCompanyId && requestedCompanyId !== ctx.companyId) {
    throw new AuthorizationError('Multi-company access is disabled in single-company ERP');
  }
  return ctx.companyId;
}

/**
 * Privilege-escalation guard:
 * An employee cannot create or modify a role containing permissions they do not possess,
 * nor grant legacy SaaS platform.* permissions.
 */
export function validateRoleAssignmentScope(
  actorPermissions: string[],
  targetPermissions: string[],
  isCompanyOwner = false,
): void {
  const forbiddenPlatform = targetPermissions.filter(
    (perm) => perm.startsWith('platform.') || perm.startsWith('reports.saas'),
  );
  if (forbiddenPlatform.length > 0) {
    throw new AuthorizationError('Legacy SaaS permissions cannot be assigned');
  }
  if (isCompanyOwner) return;
  const forbidden = targetPermissions.filter((perm) => !actorPermissions.includes(perm));
  if (forbidden.length > 0) {
    throw new AuthorizationError(
      `Cannot grant permissions outside actor scope: ${forbidden.join(', ')}`,
    );
  }
}
