import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';

export const CurrentUser = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthenticatedContext => {
    const req = ctx.switchToHttp().getRequest<{ user: AuthenticatedContext }>();
    return req.user;
  },
);
