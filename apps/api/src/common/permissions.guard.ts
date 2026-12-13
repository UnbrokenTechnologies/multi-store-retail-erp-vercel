import { CanActivate, ExecutionContext, ForbiddenException, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { REQUIRED_PERMISSIONS_KEY } from './permissions.decorator';

@Injectable()
export class PermissionsGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredPermissions = this.reflector.getAllAndOverride<string[]>(
      REQUIRED_PERMISSIONS_KEY,
      [context.getHandler(), context.getClass()],
    );

    if (!requiredPermissions || requiredPermissions.length === 0) {
      return true;
    }

    const req = context.switchToHttp().getRequest<{ user?: AuthenticatedContext }>();
    const user = req.user;
    if (!user) {
      throw new ForbiddenException('Missing authenticated employee context');
    }

    if (user.roles.includes('Company Owner')) {
      return true;
    }

    const hasAny = requiredPermissions.some((p) => user.permissions.includes(p));
    if (!hasAny) {
      throw new ForbiddenException(
        `Missing required permission (${requiredPermissions.join(' or ')})`,
      );
    }

    return true;
  }
}
