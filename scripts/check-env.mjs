import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const envPath = resolve(process.cwd(), '.env');
const requiredKeys = [
  'SUPABASE_URL',
  'SUPABASE_PUBLISHABLE_KEY',
  'SUPABASE_SECRET_KEY',
  'APP_COMPANY_ID',
  'APP_INTERNAL_TENANT_ID',
];

if (!existsSync(envPath)) {
  console.warn('Warning: .env not found at workspace root. Copy .env.example to .env.');
  process.exit(0);
}

const raw = readFileSync(envPath, 'utf8');
const presentKeys = new Set(
  raw
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith('#') && line.includes('='))
    .map((line) => line.split('=')[0].trim()),
);

const missing = requiredKeys.filter((k) => !presentKeys.has(k));
if (missing.length > 0) {
  console.error('Missing required .env keys:', missing.join(', '));
  process.exit(1);
}

console.log('Environment key check passed. Present keys:', [...presentKeys].join(', '));
