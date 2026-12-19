#!/usr/bin/env node
/**
 * Verifies the Supabase Cloud project in .env.local: reachable, keys accepted,
 * migrations applied, and the access rules live (anon cannot read letters;
 * the media bucket is private). Prints no secret values.
 *
 * Usage: pnpm check:supabase
 */
const url = process.env.NEXT_PUBLIC_SUPABASE_URL?.replace(/\/+$/, '');
const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
const service = process.env.SUPABASE_SERVICE_ROLE_KEY;

function fail(message) {
  console.error(`✗ ${message}`);
  process.exitCode = 1;
}

if (!url || !anon) {
  fail('NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY must be set in .env.local.');
  process.exit(1);
}

let host;
try {
  host = new URL(url).host;
} catch {
  fail('NEXT_PUBLIC_SUPABASE_URL is not a valid URL.');
  process.exit(1);
}

console.log(`Checking Supabase project at ${host} …`);

const headers = (key) => ({ apikey: key, Authorization: `Bearer ${key}` });

async function probe(label, key) {
  const response = await fetch(`${url}/auth/v1/settings`, { headers: headers(key) });
  if (response.ok) {
    console.log(`✓ ${label} key accepted (auth settings reachable).`);
    return response.json();
  }
  fail(`${label} key rejected: HTTP ${response.status}.`);
  return null;
}

/** After `supabase db push`: the schema is there and its rules hold. */
async function checkSchema() {
  const templates = await fetch(`${url}/rest/v1/templates?select=slug`, { headers: headers(anon) });
  if (templates.status === 404) {
    fail('Migrations are not applied yet: run `pnpm dlx supabase db push` (README, step 3).');
    return;
  }
  const rows = templates.ok ? await templates.json() : [];
  if (Array.isArray(rows) && rows.length > 0) {
    console.log(`✓ Migrations applied: ${rows.length} templates visible to the public.`);
  } else {
    fail(`Templates are not readable (HTTP ${templates.status}). Check the migrations.`);
  }

  const letters = await fetch(`${url}/rest/v1/letters?select=id&limit=1`, {
    headers: headers(anon),
  });
  if (letters.ok)
    fail('DANGER: anonymous visitors can read `letters`. Access-control migration missing.');
  else console.log(`✓ Letters are closed to anonymous visitors (HTTP ${letters.status}).`);

  if (!service) return;
  const bucket = await fetch(`${url}/storage/v1/bucket/letter-media`, {
    headers: headers(service),
  });
  if (!bucket.ok) {
    fail(`Media bucket missing (HTTP ${bucket.status}). Check the storage migration.`);
  } else if ((await bucket.json()).public !== false) {
    fail('DANGER: the letter-media bucket is public.');
  } else {
    console.log('✓ Media bucket exists and is private.');
  }
}

try {
  const settings = await probe('Public (anon/publishable)', anon);
  if (settings && settings.mailer_autoconfirm === true) {
    console.warn('! "Confirm email" is off: new accounts are not asked to verify their address.');
  }
  if (service) {
    await probe('Service-role (server)', service);
  } else {
    console.warn('! SUPABASE_SERVICE_ROLE_KEY is not set: rate limits and email logs need it.');
  }
  await checkSchema();
} catch (error) {
  fail(`Could not reach Supabase: ${error instanceof Error ? error.message : String(error)}`);
}
