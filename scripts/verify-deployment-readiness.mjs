import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const checks = [];

function check(name, passed, details) {
  checks.push({ name, passed, details });
  const tag = passed ? 'PASS' : 'FAIL';
  console.log(`[${tag}] ${name}: ${details}`);
}

const rootPkg = JSON.parse(readFileSync(resolve(ROOT, 'package.json'), 'utf8'));
check('Project identity', rootPkg.name === 'multi-store-retail-erp-vercel', rootPkg.name);

const desktopPkg = JSON.parse(readFileSync(resolve(ROOT, 'apps/pos-desktop/package.json'), 'utf8'));
check(
  'Desktop POS isolated appId',
  desktopPkg.build?.appId === 'com.retailerp.posdesktop.verceltest',
  desktopPkg.build?.appId,
);

const backupMgr = readFileSync(resolve(ROOT, 'apps/pos-desktop/backup-manager.cjs'), 'utf8');
check(
  'Desktop POS isolated userData folder',
  backupMgr.includes('Retail ERP POS Test'),
  'Uses POS_USERDATA_FOLDER or Retail ERP POS Test',
);

for (const app of ['retail-pos', 'back-office', 'stock-audit', 'company-admin', 'api']) {
  check(
    `Vercel config present (${app})`,
    existsSync(resolve(ROOT, `apps/${app}/vercel.json`)),
    `apps/${app}/vercel.json`,
  );
}

for (const app of ['retail-pos', 'back-office', 'stock-audit', 'company-admin']) {
  const cfg = readFileSync(resolve(ROOT, `apps/${app}/next.config.mjs`), 'utf8');
  check(
    `Cloudflare Pages static export ready (${app})`,
    cfg.includes("NEXT_OUTPUT_MODE === 'export'"),
    `apps/${app}/next.config.mjs`,
  );
}

check(
  'PWA Service Worker present (retail-pos)',
  existsSync(resolve(ROOT, 'apps/retail-pos/public/sw.js')),
  'apps/retail-pos/public/sw.js',
);

check(
  'Cloudflare Worker gateway present',
  existsSync(resolve(ROOT, 'workers/erp-edge-gateway/wrangler.toml')),
  'workers/erp-edge-gateway/wrangler.toml',
);

check(
  'Additive migration 0015 present',
  existsSync(resolve(ROOT, 'supabase/migrations/0015_serverless_durable_jobs_and_quotas.sql')),
  '0015_serverless_durable_jobs_and_quotas.sql',
);

const failed = checks.filter((c) => !c.passed);
if (failed.length > 0) {
  console.error(`\nDeployment readiness failed (${failed.length} check(s)).`);
  process.exit(1);
}
console.log(`\nAll ${checks.length} deployment readiness checks passed.`);
