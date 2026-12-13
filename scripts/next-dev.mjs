import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { loadRootEnv } from './next-env.mjs';

loadRootEnv(process.env);

const [, , mode = 'dev', envKey = 'PORT', defaultPort = '3000'] = process.argv;
const port = process.env[envKey] || defaultPort;
const require = createRequire(import.meta.url);
const nextBin = require.resolve('next/dist/bin/next');

const child = spawn(process.execPath, [nextBin, mode, '-p', String(port)], {
  stdio: 'inherit',
  env: { ...process.env, PORT: String(port) },
});

child.on('exit', (code) => process.exit(code ?? 0));
