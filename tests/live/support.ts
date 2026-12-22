import { createHmac } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { expect, type Page } from '../e2e/fixtures';

/**
 * Shared by the live checks (playwright.live.config.ts): the dev project's
 * service-role client, throwaway accounts and the recipient's gestures.
 * Every account made here is named maktora-live-…@example.com and is deleted
 * by the test that made it.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY!;
const ref = /^https:\/\/([a-z0-9]+)\.supabase\.co/u.exec(url ?? '')?.[1];
if (!ref || !serviceKey) throw new Error('The live check needs the dev project in .env.local.');
if (process.env.SUPABASE_PROJECT_REF && process.env.SUPABASE_PROJECT_REF !== ref)
  throw new Error('NEXT_PUBLIC_SUPABASE_URL and SUPABASE_PROJECT_REF disagree; refusing to run.');

export const admin = createClient(url, serviceKey, { auth: { persistSession: false } });

export interface Throwaway {
  id: string;
  email: string;
  password: string;
}

export async function createThrowaway(displayName = 'Jonli Sinov'): Promise<Throwaway> {
  const stamp = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
  const email = `maktora-live-${stamp}@example.com`;
  const password = `Live-${stamp}-${Math.random().toString(36).slice(2)}!`;
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: { display_name: displayName, locale: 'uz' },
  });
  if (error) throw error;
  return { id: data.user.id, email, password };
}

/** Files first, then the account (its letters go with it). Safe to call twice. */
export async function removeThrowaway(userId: string | null | undefined) {
  if (!userId) return;
  const { data: still } = await admin.auth.admin.getUserById(userId);
  if (!still.user) return;
  const { data: letters } = await admin.from('letters').select('id').eq('owner_id', userId);
  for (const letter of letters ?? []) {
    const folder = `${userId}/${letter.id}`;
    const { data: files } = await admin.storage.from('letter-media').list(folder);
    if (files?.length)
      await admin.storage.from('letter-media').remove(files.map((f) => `${folder}/${f.name}`));
  }
  await admin.auth.admin.deleteUser(userId);
}

export async function signIn(page: Page, user: Throwaway) {
  await page.goto('/login');
  await page.getByLabel('Email').fill(user.email);
  await page.getByLabel('Parol', { exact: true }).fill(user.password);
  await page.getByRole('button', { name: 'Kirish' }).click();
}

/** The sealed envelope floats; click it where it is. */
export async function openEnvelope(page: Page) {
  await page.getByRole('button', { name: 'Konvertni ochish' }).click({ force: true });
}

/** Press and hold the wax until it breaks. */
export async function breakSeal(page: Page) {
  const seal = page.getByRole('button', { name: 'Muhrni sindirish uchun bosib turing' });
  await seal.waitFor();
  const box = (await seal.boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.waitForTimeout(1250);
  await page.mouse.up();
  await expect(page.getByRole('heading', { name: 'Mana. Ochildi.' })).toBeVisible();
}

// ── TOTP (RFC 6238: SHA-1, 30 s, 6 digits), as an authenticator app computes it ──

function base32Decode(input: string): Buffer {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of input.replace(/[\s=]/gu, '').toUpperCase()) {
    const index = alphabet.indexOf(char);
    if (index < 0) throw new Error('Not a base32 secret.');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function totp(secret: string, at = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30_000)));
  const digest = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = digest[digest.length - 1]! & 0x0f;
  const code = (digest.readUInt32BE(offset) & 0x7fffffff) % 1_000_000;
  return code.toString().padStart(6, '0');
}

/** Waits for the next 30-second window, so a code is never used twice. */
export async function nextTotpWindow(page: Page) {
  await page.waitForTimeout(30_000 - (Date.now() % 30_000) + 1_000);
}
