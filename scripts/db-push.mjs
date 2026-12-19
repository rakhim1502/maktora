/**
 * Applies new migrations in supabase/migrations to the DEV Supabase project.
 *
 *   pnpm db:push              apply
 *   pnpm db:push --dry-run    list what would be applied, change nothing
 *
 * Why not plain `supabase db push`:
 *  - without --remote, the Supabase CLI targets a local Docker database, which
 *    Maktora does not use;
 *  - the project's direct database host (db.<ref>.supabase.co) has only an
 *    IPv6 address, and many networks have no IPv6, so it times out.
 * This script connects through the project's connection pooler instead, which
 * has an IPv4 address.
 *
 * Reads SUPABASE_PROJECT_REF and SUPABASE_DB_PASSWORD from .env.local. The
 * pooler host comes from SUPABASE_POOLER_HOST, or from the CLI's link
 * (`pnpm dlx supabase link --project-ref <ref>` saves it). As a guard against
 * pushing to the wrong project, a linked project that differs from
 * SUPABASE_PROJECT_REF is refused. The password is never printed.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';

const fail = (message) => {
  console.error(`✗ ${message}`);
  process.exit(1);
};

const ref = process.env.SUPABASE_PROJECT_REF?.trim();
const password = process.env.SUPABASE_DB_PASSWORD ?? '';
if (!ref || !/^[a-z0-9]{20}$/.test(ref)) {
  fail('SUPABASE_PROJECT_REF is missing or malformed in .env.local (20 lowercase letters/digits).');
}
if (!password) fail('SUPABASE_DB_PASSWORD is missing in .env.local.');

const linkedRefFile = 'supabase/.temp/project-ref';
const linkedRef = existsSync(linkedRefFile) ? readFileSync(linkedRefFile, 'utf8').trim() : null;
if (linkedRef && linkedRef !== ref) {
  fail(
    `This folder is linked to ${linkedRef}, but .env.local names ${ref}. ` +
      `Link the dev project first: pnpm dlx supabase link --project-ref ${ref}`,
  );
}

let host = process.env.SUPABASE_POOLER_HOST?.trim() || null;
if (!host && existsSync('supabase/.temp/pooler-url')) {
  // postgresql://postgres.<ref>@<host>:<port>/postgres
  const saved = readFileSync('supabase/.temp/pooler-url', 'utf8').trim();
  const match = /^postgres(?:ql)?:\/\/postgres\.([a-z0-9]{20})(?::[^@]*)?@([^/]+)\//.exec(saved);
  if (match && match[1] === ref) host = match[2];
}
if (!host) {
  fail(
    'Pooler host unknown. Run `pnpm dlx supabase link --project-ref ' +
      ref +
      '`, or set SUPABASE_POOLER_HOST (Dashboard → Connect → Session pooler, e.g. ' +
      'aws-1-eu-west-1.pooler.supabase.com:5432).',
  );
}
if (!host.includes(':')) host += ':5432'; // session mode, which migrations need

const url = `postgresql://postgres.${ref}:${encodeURIComponent(password)}@${host}/postgres`;
const args = ['dlx', 'supabase', 'db', 'push', `--remote=${url}`, ...process.argv.slice(2)];

// Run pnpm without a shell, so the password is never parsed by one.
const pnpm = process.env.npm_execpath;
const result = pnpm
  ? spawnSync(process.execPath, [pnpm, ...args], { encoding: 'utf8' })
  : fail('Run this through pnpm: pnpm db:push');

const redact = (text) => (text ?? '').replaceAll(url, '<pooler>').replaceAll(password, '***');
process.stdout.write(redact(result.stdout));
process.stderr.write(redact(result.stderr));
process.exit(result.status ?? 1);
