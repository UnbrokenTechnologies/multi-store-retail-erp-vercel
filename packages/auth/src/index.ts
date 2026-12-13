import { createHash } from 'node:crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { AuthenticatedContext } from '@multi-store-retail-erp/types';
import { resolveAllowedApps } from '@multi-store-retail-erp/rbac';

export interface VerifiedJwtClaims {
  sub: string;
  email?: string;
  session_id?: string;
  exp?: number;
}

interface CachedClaimsEntry {
  claims: VerifiedJwtClaims;
  expiresAtMs: number;
}

export class SupabaseTokenVerifier {
  private jwks: unknown = null;
  private readonly verifiedCache = new Map<string, CachedClaimsEntry>();
  private readonly inFlight = new Map<string, Promise<VerifiedJwtClaims>>();

  constructor(
    private readonly supabaseUrl: string,
    private readonly jwtSecret?: string,
    private readonly supabaseAdmin?: SupabaseClient,
  ) {}

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  invalidateToken(token?: string): void {
    if (!token) return;
    this.verifiedCache.delete(this.hashToken(token));
  }

  clearCache(): void {
    this.verifiedCache.clear();
  }

  async verifyAccessToken(token: string): Promise<VerifiedJwtClaims> {
    if (!token || token.split('.').length !== 3) {
      throw new Error('Malformed bearer token');
    }

    const cacheKey = this.hashToken(token);
    const now = Date.now();
    const cached = this.verifiedCache.get(cacheKey);
    if (cached && cached.expiresAtMs > now) {
      return cached.claims;
    }
    if (cached) {
      this.verifiedCache.delete(cacheKey);
    }

    const pending = this.inFlight.get(cacheKey);
    if (pending) {
      return pending;
    }

    const work = this.verifyUncached(token)
      .then((claims) => {
        const tokenExpMs = claims.exp ? claims.exp * 1000 : now + 60_000;
        const expiresAtMs = Math.min(tokenExpMs, now + 60_000);
        if (expiresAtMs > Date.now()) {
          if (this.verifiedCache.size >= 2000) {
            const firstKey = this.verifiedCache.keys().next().value;
            if (firstKey) this.verifiedCache.delete(firstKey);
          }
          this.verifiedCache.set(cacheKey, { claims, expiresAtMs });
        }
        return claims;
      })
      .finally(() => {
        this.inFlight.delete(cacheKey);
      });

    this.inFlight.set(cacheKey, work);
    return work;
  }

  private async verifyUncached(token: string): Promise<VerifiedJwtClaims> {
    const { createRemoteJWKSet, jwtVerify } = await import('jose');

    if (this.jwtSecret) {
      const secret = new TextEncoder().encode(this.jwtSecret);
      const { payload } = await jwtVerify(token, secret, {
        algorithms: ['HS256'],
      });
      if (!payload.sub) throw new Error('Token missing subject');
      return {
        sub: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : undefined,
        session_id: typeof payload.session_id === 'string' ? payload.session_id : undefined,
        exp: payload.exp,
      };
    }

    try {
      if (!this.jwks) {
        this.jwks = createRemoteJWKSet(
          new URL(`${this.supabaseUrl.replace(/\/$/, '')}/auth/v1/.well-known/jwks.json`),
        );
      }
      const { payload } = await jwtVerify(token, this.jwks as Parameters<typeof jwtVerify>[1]);
      if (!payload.sub) throw new Error('Token missing subject');
      return {
        sub: payload.sub,
        email: typeof payload.email === 'string' ? payload.email : undefined,
        session_id: typeof payload.session_id === 'string' ? payload.session_id : undefined,
        exp: payload.exp,
      };
    } catch {
      if (!this.supabaseAdmin) {
        throw new Error('Unable to verify Supabase token without JWT secret or admin client');
      }
      const { data, error } = await this.supabaseAdmin.auth.getUser(token);
      if (error || !data.user) {
        throw new Error('Invalid or expired Supabase session');
      }
      return {
        sub: data.user.id,
        email: data.user.email,
      };
    }
  }
}

export function buildAuthenticatedContext(params: {
  userId: string;
  email: string;
  employeeId: string;
  employeeName: string;
  employeeCode: string;
  companyId: string;
  companyName: string;
  roles: string[];
  permissions: string[];
  locationIds: string[];
  storeIds: string[];
  warehouseIds: string[];
  registerIds: string[];
}): AuthenticatedContext {
  return {
    ...params,
    allowedApps: resolveAllowedApps({
      roles: params.roles,
      permissions: params.permissions,
    }),
  };
}
