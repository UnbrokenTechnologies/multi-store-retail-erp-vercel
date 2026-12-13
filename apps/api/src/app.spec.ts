import { ForbiddenException } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { PermissionsGuard } from './common/permissions.guard';

describe('PermissionsGuard (Single-Company RBAC)', () => {
  it('denies access when required permission is missing', () => {
    const reflector = {
      getAllAndOverride: () => ['company.profile:edit'],
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    const ctx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user: { roles: ['Cashier'], permissions: ['pos.billing:view'] } }),
      }),
    } as never;

    expect(() => guard.canActivate(ctx)).toThrow(ForbiddenException);
  });

  it('allows Company Owner regardless of explicit permission array', () => {
    const reflector = {
      getAllAndOverride: () => ['company.profile:edit'],
    } as unknown as Reflector;
    const guard = new PermissionsGuard(reflector);
    const ctx = {
      getHandler: () => ({}),
      getClass: () => ({}),
      switchToHttp: () => ({
        getRequest: () => ({ user: { roles: ['Company Owner'], permissions: [] } }),
      }),
    } as never;

    expect(guard.canActivate(ctx)).toBe(true);
  });
});
