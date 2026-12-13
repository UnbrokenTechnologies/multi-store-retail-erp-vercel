import { spawnSync } from 'node:child_process';

const apps = [
  '@multi-store-retail-erp/retail-pos',
  '@multi-store-retail-erp/back-office',
  '@multi-store-retail-erp/stock-audit',
  '@multi-store-retail-erp/company-admin',
];

const filterArgs = apps.flatMap((a) => ['--filter', a]);
const res = spawnSync(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['turbo', 'run', 'build', ...filterArgs],
  {
    stdio: 'inherit',
    shell: true,
    env: {
      ...process.env,
      NEXT_OUTPUT_MODE: 'export',
    },
  },
);

process.exit(res.status ?? 1);
