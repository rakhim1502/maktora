#!/usr/bin/env node
/**
 * Brand guard: fails if the design canvas's working name ("SecretLink") leaks
 * into anything that ships. The read-only design reference and the docs that
 * explain the rename are excluded on purpose.
 *
 * Usage: pnpm brand:check
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = process.cwd();
const SCAN = ['src', 'public', 'supabase', 'tests', 'scripts', 'README.md', '.env.example'];
const SKIP_DIRS = new Set(['node_modules', '.next', 'design-reference']);
const TEXT_EXT = /\.(tsx?|jsx?|mjs|cjs|json|css|md|mdx|sql|html|svg|txt|ya?ml|toml|example)$/i;
const PATTERN = /secret[\s_-]*link/i;
const SELF = relative(ROOT, new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));

const hits = [];

function scan(path) {
  let stat;
  try {
    stat = statSync(path);
  } catch {
    return;
  }
  if (stat.isDirectory()) {
    for (const entry of readdirSync(path)) {
      if (!SKIP_DIRS.has(entry)) scan(join(path, entry));
    }
    return;
  }
  const rel = relative(ROOT, path);
  if (!TEXT_EXT.test(path) || rel === SELF) return;
  // The brand test asserts the guard itself; it legitimately names the pattern.
  if (rel.replaceAll('\\', '/') === 'tests/unit/brand.test.ts') return;
  const lines = readFileSync(path, 'utf8').split('\n');
  lines.forEach((line, index) => {
    if (PATTERN.test(line)) hits.push(`${rel}:${index + 1}: ${line.trim().slice(0, 120)}`);
  });
}

for (const target of SCAN) scan(join(ROOT, target));

if (hits.length > 0) {
  console.error(`✗ Found ${hits.length} reference(s) to the old working name:\n`);
  for (const hit of hits) console.error('  ' + hit);
  process.exit(1);
}
console.log('✓ No SecretLink references in shipped code.');
