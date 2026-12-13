import { BadGatewayException, ForbiddenException, NotFoundException } from '@nestjs/common';
import {
  assertLocationAccess,
  assertRegisterAccess,
  assertSingleCompanyScope,
} from '@multi-store-retail-erp/rbac';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';

const internalTenantMap = new WeakMap<AuthenticatedContext, string>();

export function bindInternalTenant(user: AuthenticatedContext, internalTenantId: string): void {
  internalTenantMap.set(user, internalTenantId);
}

/**
 * Resolves the server-authoritative internal tenant ID for the single company.
 * Rejects any attempt by a caller to override it with a different tenant ID.
 */
export function resolveTenantId(
  user: AuthenticatedContext,
  requestedTenantId?: string | null,
): string {
  const bound = internalTenantMap.get(user) || process.env.APP_INTERNAL_TENANT_ID?.trim();
  if (!bound) {
    throw new ForbiddenException('Single-company internal tenant binding unavailable');
  }
  if (requestedTenantId && requestedTenantId !== bound) {
    throw new ForbiddenException('Multi-tenant switching is disabled in single-company ERP');
  }
  return bound;
}

export function resolveCompanyId(
  user: AuthenticatedContext,
  requestedCompanyId?: string | null,
): string {
  try {
    return assertSingleCompanyScope(user, requestedCompanyId);
  } catch (err) {
    throw new ForbiddenException(err instanceof Error ? err.message : 'Company scope denied');
  }
}

export function resolveLocationAccess(user: AuthenticatedContext, locationId: string): void {
  try {
    assertLocationAccess(user, locationId);
  } catch (err) {
    throw new ForbiddenException(err instanceof Error ? err.message : 'Store/location access denied');
  }
}

export function resolveRegisterAccess(user: AuthenticatedContext, registerId: string): void {
  try {
    assertRegisterAccess(user, registerId);
  } catch (err) {
    throw new ForbiddenException(err instanceof Error ? err.message : 'Billing counter access denied');
  }
}

export function unwrapSupabase<T>(
  result: { data: T; error: { message: string } | null },
  context: string,
): NonNullable<T> {
  if (result.error) {
    throw new BadGatewayException(`${context}: ${result.error.message}`);
  }
  if (result.data === null || result.data === undefined) {
    throw new NotFoundException(`${context}: record not found`);
  }
  return result.data as NonNullable<T>;
}
