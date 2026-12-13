import { z } from 'zod';
import type { AppCode } from '@multi-store-retail-erp/types';

export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  SUPABASE_URL: z.string().url().optional(),
  SUPABASE_PUBLISHABLE_KEY: z.string().min(1).optional(),
  SUPABASE_SECRET_KEY: z.string().min(1).optional(),
  SUPABASE_JWT_SECRET: z.string().min(1).optional(),
  DATABASE_URL: z.string().min(1).optional(),
  APP_COMPANY_ID: z.string().uuid().optional(),
  APP_INTERNAL_TENANT_ID: z.string().uuid().optional(),
  POS_PORT: z.coerce.number().int().positive().default(3000),
  BACK_OFFICE_PORT: z.coerce.number().int().positive().default(3001),
  STOCK_AUDIT_PORT: z.coerce.number().int().positive().default(3002),
  COMPANY_ADMIN_PORT: z.coerce.number().int().positive().default(3003),
  API_PORT: z.coerce.number().int().positive().default(4000),
  API_HOST: z.string().default('127.0.0.1'),
  SERVERLESS_MODE: z.enum(['true', 'false']).optional(),
  DISABLE_IN_PROCESS_SCHEDULER: z.enum(['true', 'false']).optional(),
  PG_POOL_MAX: z.coerce.number().int().positive().max(30).optional(),
  CRON_SECRET: z.string().min(16).optional(),
  NEXT_OUTPUT_MODE: z.enum(['default', 'export']).default('default'),
  CORS_ORIGINS: z
    .string()
    .default(
      'http://localhost:3000,http://localhost:3001,http://localhost:3002,http://localhost:3003,http://127.0.0.1:3000,http://127.0.0.1:3001,http://127.0.0.1:3002,http://127.0.0.1:3003',
    ),
  RATE_LIMIT_TTL_MS: z.coerce.number().int().positive().default(60000),
  RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  PAYMENT_MODE: z.enum(['MOCK', 'SANDBOX', 'LIVE']).default('MOCK'),
  OFFLINE_SESSION_TTL_HOURS: z.coerce.number().int().positive().default(12),
  BACKUP_STORAGE_PROVIDER: z.enum(['local_encrypted', 'supabase_private', 's3_compatible']).default('local_encrypted'),
  BACKUP_STORAGE_DIR: z.string().default('./data/backups'),
  BACKUP_ENCRYPTION_KEY: z.string().min(16).optional(),
  BACKUP_SUPABASE_BUCKET: z.string().default('erp-backups-private'),
  BACKUP_S3_BUCKET: z.string().optional(),
  BACKUP_S3_REGION: z.string().default('auto'),
  BACKUP_S3_ENDPOINT: z.string().optional(),
  BACKUP_S3_ACCESS_KEY_ID: z.string().optional(),
  BACKUP_S3_SECRET_ACCESS_KEY: z.string().optional(),
  SUPABASE_ACCESS_TOKEN: z.string().optional(),
  CLOUDFLARE_ACCOUNT_ID: z.string().optional(),
  CLOUDFLARE_API_TOKEN: z.string().optional(),
  QUOTA_WARN_PERCENT: z.coerce.number().min(1).max(100).default(70),
  QUOTA_HIGH_PERCENT: z.coerce.number().min(1).max(100).default(85),
  QUOTA_CRITICAL_PERCENT: z.coerce.number().min(1).max(100).default(95),
  POS_USERDATA_FOLDER: z.string().default('Retail ERP POS Test'),
  UPDATE_CHANNEL: z.enum(['beta', 'latest']).default('beta'),
  APP_VERSION: z.string().default('1.0.0'),
});

export function isServerlessRuntime(env: Record<string, string | undefined> = process.env): boolean {
  return (
    env.VERCEL === '1' ||
    env.SERVERLESS_MODE === 'true' ||
    Boolean(env.AWS_LAMBDA_FUNCTION_NAME) ||
    Boolean(env.CF_PAGES)
  );
}

export type AppEnvConfig = z.infer<typeof EnvSchema>;

export function loadServerEnv(env: Record<string, string | undefined> = process.env): AppEnvConfig {
  return EnvSchema.parse(env);
}

export interface AppDescriptor {
  code: AppCode;
  name: string;
  shortName: string;
  description: string;
  defaultPort: number;
  urlEnvKey: string;
}

export const ERP_APPS: AppDescriptor[] = [
  {
    code: 'retail-pos',
    name: 'Retail POS',
    shortName: 'POS',
    description: 'High-speed billing, GST invoicing, returns, exchanges & cash register',
    defaultPort: 3000,
    urlEnvKey: 'NEXT_PUBLIC_POS_URL',
  },
  {
    code: 'back-office',
    name: 'Back Office',
    shortName: 'Back Office',
    description: 'Catalog, suppliers, procurement, stock transfers & inventory control',
    defaultPort: 3001,
    urlEnvKey: 'NEXT_PUBLIC_BACK_OFFICE_URL',
  },
  {
    code: 'stock-audit',
    name: 'Stock Audit',
    shortName: 'Audit',
    description: 'Blind physical counts, variance verification & approved adjustments',
    defaultPort: 3002,
    urlEnvKey: 'NEXT_PUBLIC_STOCK_AUDIT_URL',
  },
  {
    code: 'company-admin',
    name: 'Company Admin',
    shortName: 'Company',
    description: 'Company profile, stores, counters, employees, RBAC matrix & devices',
    defaultPort: 3003,
    urlEnvKey: 'NEXT_PUBLIC_COMPANY_ADMIN_URL',
  },
];

export function getAppUrl(code: AppCode): string {
  const app = ERP_APPS.find((a) => a.code === code);
  if (!app) return 'http://localhost:3000';
  if (typeof process !== 'undefined' && process.env && process.env[app.urlEnvKey]) {
    return process.env[app.urlEnvKey] as string;
  }
  return `http://localhost:${app.defaultPort}`;
}

export const API_PREFIX = '/api/v1';

/**
 * Normalize the API base URL so it ends cleanly with a single `/api/v1` prefix.
 */
export function normalizeApiBaseUrl(rawUrl?: string | null): string {
  const fallback = `http://127.0.0.1:4000${API_PREFIX}`;
  const trimmed = rawUrl?.trim();
  if (!trimmed) return fallback;

  const withoutTrailing = trimmed.replace(/\/+$/, '');
  const withoutApiPrefix = withoutTrailing.replace(/(?:\/api\/v1)+$/i, '');
  return `${withoutApiPrefix}${API_PREFIX}`;
}

export function getApiBaseUrl(): string {
  const raw = typeof process !== 'undefined' ? process.env.NEXT_PUBLIC_API_URL : undefined;
  return normalizeApiBaseUrl(raw);
}

/**
 * Build an API endpoint URL without duplicating or dropping `/api/v1`.
 */
export function buildApiUrl(path: string, baseUrl: string = getApiBaseUrl()): string {
  if (/^https?:\/\//i.test(path)) {
    return path;
  }
  const normalizedBase = normalizeApiBaseUrl(baseUrl);
  const cleanPath = path.startsWith('/') ? path : `/${path}`;
  const dedupedPath = cleanPath.replace(/^\/api\/v1(?=\/|$)/i, '');
  return `${normalizedBase}${dedupedPath}`;
}

export function getApiOrigin(baseUrl: string = getApiBaseUrl()): string {
  return normalizeApiBaseUrl(baseUrl).replace(/\/api\/v1$/i, '');
}
