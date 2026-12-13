import { Injectable, OnModuleDestroy } from '@nestjs/common';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  createDrizzlePgPool,
  createSupabaseAdminClient,
  createSupabaseAnonClient,
  type DrizzleDb,
} from '@multi-store-retail-erp/database';
import { SupabaseTokenVerifier } from '@multi-store-retail-erp/auth';

@Injectable()
export class SupabaseService implements OnModuleDestroy {
  private adminClient: SupabaseClient | null = null;
  private anonClient: SupabaseClient | null = null;
  private verifier: SupabaseTokenVerifier | null = null;
  private pgPool: ReturnType<typeof createDrizzlePgPool> = null;

  get isConfigured(): boolean {
    return Boolean(
      process.env.SUPABASE_URL &&
        process.env.SUPABASE_SECRET_KEY &&
        process.env.SUPABASE_PUBLISHABLE_KEY,
    );
  }

  get admin(): SupabaseClient {
    if (!this.adminClient) {
      this.adminClient = createSupabaseAdminClient();
    }
    return this.adminClient;
  }

  get anon(): SupabaseClient {
    if (!this.anonClient) {
      this.anonClient = createSupabaseAnonClient();
    }
    return this.anonClient;
  }

  get tokenVerifier(): SupabaseTokenVerifier {
    if (!this.verifier) {
      const url = process.env.SUPABASE_URL;
      if (!url) throw new Error('SUPABASE_URL is not configured');
      this.verifier = new SupabaseTokenVerifier(
        url,
        process.env.SUPABASE_JWT_SECRET,
        this.isConfigured ? this.admin : undefined,
      );
    }
    return this.verifier;
  }

  get drizzle(): DrizzleDb | null {
    if (!this.pgPool && process.env.DATABASE_URL) {
      this.pgPool = createDrizzlePgPool(process.env.DATABASE_URL);
    }
    return this.pgPool?.db ?? null;
  }

  async onModuleDestroy() {
    if (this.pgPool?.pool) {
      await this.pgPool.pool.end();
    }
  }
}
