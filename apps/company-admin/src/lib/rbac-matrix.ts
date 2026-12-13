import { DEFAULT_ROLE_PERMISSIONS, PERMISSION_ACTIONS, PERMISSION_MODULES } from '@multi-store-retail-erp/rbac';

export function getPermissionMatrixSummary() {
  return {
    modules: PERMISSION_MODULES,
    actions: PERMISSION_ACTIONS,
    defaultRoles: Object.keys(DEFAULT_ROLE_PERMISSIONS),
  };
}
