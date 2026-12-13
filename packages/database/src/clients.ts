import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema';

export type DrizzleDb = NodePgDatabase<typeof schema>;

export function createSupabaseAdminClient(
  url = process.env.SUPABASE_URL,
  secretKey = process.env.SUPABASE_SECRET_KEY,
): SupabaseClient {
  if (!url || !secretKey) {
    throw new Error('SUPABASE_URL and SUPABASE_SECRET_KEY are required for backend client');
  }
  return createClient(url, secretKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function createSupabaseAnonClient(
  url = process.env.SUPABASE_URL,
  publishableKey = process.env.SUPABASE_PUBLISHABLE_KEY,
): SupabaseClient {
  if (!url || !publishableKey) {
    throw new Error('SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY are required');
  }
  return createClient(url, publishableKey, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export function createDrizzlePgPool(connectionString = process.env.DATABASE_URL) {
  if (!connectionString) {
    return null;
  }
  const isServerless =
    process.env.VERCEL === '1' ||
    process.env.SERVERLESS_MODE === 'true' ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);
  const configuredMax = Number(process.env.PG_POOL_MAX);
  const maxConnections =
    Number.isFinite(configuredMax) && configuredMax > 0
      ? configuredMax
      : isServerless
        ? 3
        : 10;

  const isLocalHost =
    connectionString.includes('localhost') || connectionString.includes('127.0.0.1');

  const pool = new Pool({
    connectionString,
    max: maxConnections,
    idleTimeoutMillis: isServerless ? 10_000 : 30_000,
    connectionTimeoutMillis: 10_000,
    allowExitOnIdle: isServerless,
    ssl: isLocalHost ? undefined : { rejectUnauthorized: false },
  });
  const db = drizzle(pool, { schema });
  return { pool, db };
}
