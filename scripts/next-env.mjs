import { existsSync, readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const ROOT_ENV_PATH = resolve(SCRIPT_DIR, '../.env');

/**
 * Parse the monorepo root `.env` and populate `targetEnv` for keys not already defined.
 */
export function loadRootEnv(targetEnv = process.env) {
  if (!existsSync(ROOT_ENV_PATH)) {
    return {};
  }

  const loaded = {};
  const lines = readFileSync(ROOT_ENV_PATH, 'utf8').split(/\r?\n/);
  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;

    const eqIndex = line.indexOf('=');
    if (eqIndex <= 0) continue;

    const key = line.slice(0, eqIndex).trim();
    let value = line.slice(eqIndex + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }

    loaded[key] = value;
    if (targetEnv[key] === undefined) {
      targetEnv[key] = value;
    }
  }
  return loaded;
}

/**
 * Extract `NEXT_PUBLIC_*` variables (root `.env` merged with `process.env` overrides) for Next.js config.
 */
export function getNextPublicEnv() {
  loadRootEnv(process.env);
  const publicEnv = {};
  for (const [key, value] of Object.entries(process.env)) {
    if (key.startsWith('NEXT_PUBLIC_') && typeof value === 'string') {
      publicEnv[key] = value;
    }
  }
  return publicEnv;
}
