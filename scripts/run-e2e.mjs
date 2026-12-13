import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const ROOT = process.cwd();
const processes = [];

const PORTS = {
  api: process.env.E2E_API_PORT || '4100',
  pos: process.env.E2E_POS_PORT || '3100',
  backOffice: process.env.E2E_BACK_OFFICE_PORT || '3101',
  stockAudit: process.env.E2E_STOCK_AUDIT_PORT || '3102',
  companyAdmin: process.env.E2E_COMPANY_ADMIN_PORT || '3103',
};

function startProcess(name, command, args, cwd, extraEnv = {}) {
  const child = spawn(command, args, {
    cwd: resolve(ROOT, cwd),
    stdio: 'pipe',
    env: { ...process.env, ...extraEnv },
  });
  child.stderr.on('data', (d) => {
    const line = d.toString();
    if (line.toLowerCase().includes('error')) {
      process.stderr.write(`[${name}] ${line}`);
    }
  });
  processes.push(child);
  return child;
}

async function waitForUrl(url, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url);
      if (res.status < 500) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function runSyncLike(command, args, extraEnv = {}) {
  return new Promise((resolveCode) => {
    const child = spawn(command, args, {
      cwd: ROOT,
      stdio: 'inherit',
      shell: true,
      env: { ...process.env, ...extraEnv },
    });
    child.on('exit', (c) => resolveCode(c ?? 1));
  });
}

function cleanup() {
  for (const child of processes) {
    try {
      child.kill();
    } catch {
      // ignore
    }
  }
}

async function main() {
  try {
    const buildCode = await runSyncLike(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['turbo', 'run', 'build', '--concurrency=2'],
      { NEXT_DIST_DIR: '.next-e2e' },
    );
    if (buildCode !== 0) {
      process.exit(buildCode);
    }

    startProcess('api', process.execPath, ['dist/main.js'], 'apps/api', {
      API_PORT: PORTS.api,
    });
    startProcess(
      'pos',
      process.execPath,
      ['../../scripts/next-dev.mjs', 'start', 'POS_PORT', PORTS.pos],
      'apps/retail-pos',
      { POS_PORT: PORTS.pos, NEXT_DIST_DIR: '.next-e2e' },
    );
    startProcess(
      'back-office',
      process.execPath,
      ['../../scripts/next-dev.mjs', 'start', 'BACK_OFFICE_PORT', PORTS.backOffice],
      'apps/back-office',
      { BACK_OFFICE_PORT: PORTS.backOffice, NEXT_DIST_DIR: '.next-e2e' },
    );
    startProcess(
      'stock-audit',
      process.execPath,
      ['../../scripts/next-dev.mjs', 'start', 'STOCK_AUDIT_PORT', PORTS.stockAudit],
      'apps/stock-audit',
      { STOCK_AUDIT_PORT: PORTS.stockAudit, NEXT_DIST_DIR: '.next-e2e' },
    );
    startProcess(
      'company-admin',
      process.execPath,
      ['../../scripts/next-dev.mjs', 'start', 'COMPANY_ADMIN_PORT', PORTS.companyAdmin],
      'apps/company-admin',
      { COMPANY_ADMIN_PORT: PORTS.companyAdmin, NEXT_DIST_DIR: '.next-e2e' },
    );

    await Promise.all([
      waitForUrl(`http://127.0.0.1:${PORTS.api}/api/v1/health`),
      waitForUrl(`http://127.0.0.1:${PORTS.pos}`),
      waitForUrl(`http://127.0.0.1:${PORTS.backOffice}`),
      waitForUrl(`http://127.0.0.1:${PORTS.stockAudit}`),
      waitForUrl(`http://127.0.0.1:${PORTS.companyAdmin}`),
    ]);

    console.log('All 5 E2E servers ready. Running Playwright E2E suite...');
    const code = await runSyncLike(
      process.platform === 'win32' ? 'npx.cmd' : 'npx',
      ['playwright', 'test', '--config', 'tests/e2e/playwright.config.ts'],
      {
        E2E_API_PORT: PORTS.api,
        E2E_POS_PORT: PORTS.pos,
        E2E_BACK_OFFICE_PORT: PORTS.backOffice,
        E2E_STOCK_AUDIT_PORT: PORTS.stockAudit,
        E2E_COMPANY_ADMIN_PORT: PORTS.companyAdmin,
      },
    );
    cleanup();
    process.exit(code);
  } catch (err) {
    cleanup();
    console.error(err);
    process.exit(1);
  }
}

main();
