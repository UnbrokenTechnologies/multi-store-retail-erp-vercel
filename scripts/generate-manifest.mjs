import { readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const EXCLUDE = new Set([
  'node_modules',
  '.git',
  '.next',
  '.next-e2e',
  'dist',
  'release',
  'coverage',
  '.turbo',
  'test-results',
  'playwright-report',
]);

function walk(dir, out = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (EXCLUDE.has(entry.name) || entry.name === '.env') continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      walk(full, out);
    } else {
      const size = statSync(full).size;
      out.push(`${relative(ROOT, full).replace(/\\/g, '/')} (${size} bytes)`);
    }
  }
  return out;
}

const files = walk(ROOT).sort();
writeFileSync(join(ROOT, 'SOURCE_MANIFEST.txt'), `${files.join('\n')}\n`, 'utf8');
console.log(`Generated SOURCE_MANIFEST.txt with ${files.length} source files.`);
