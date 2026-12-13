import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC_KEY = 'erp:isPublic';
export const REQUIRED_PERMISSIONS_KEY = 'erp:requiredPermissions';

export const Public = () => SetMetadata(IS_PUBLIC_KEY, true);
export const RequirePermissions = (...permissions: string[]) =>
  SetMetadata(REQUIRED_PERMISSIONS_KEY, permissions);
