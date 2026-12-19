'use server';

import { getCurrentUser } from '@/lib/auth/session';
import { isSupabaseConfigured } from '@/lib/env';
import { createSupabaseServerClient } from '@/lib/supabase/server';
import { safeTimeZone } from '@/lib/utils/time';
import type { Database } from '@/types/database';
import { titleFromDoc } from '@/features/dashboard/model';
import { getOwnProfile } from '@/features/profiles/server/queries';
import { checkRateLimit, RATE_LIMITS } from '@/features/security/server/rate-limit';
import { EMPTY_DOC, PAGES_MAX, type LetterDoc } from '../document';
import { isLetterOccasion } from '../occasions';
import { zonedToUtc } from '../schedule';
import {
  draftPatchSchema,
  surpriseInputSchema,
  type DraftPatch,
  type SurpriseInput,
} from '../schemas';
import { parseThemeOverrides, templateBySlug, themeOverridesSchema } from '../theme';
import { failure, type StudioResult } from './results';

/**
 * The studio's drafts: create, autosave, pages and surprise. Everything runs
 * as the signed-in user, so Row Level Security decides what they may touch;
 * these actions add validation and the autosave version check.
 *
 * Locks, uploads and sealing need server-only powers and live in their own
 * modules (lock-actions.ts, media-actions.ts, publish-actions.ts).
 */

type LetterUpdate = Database['public']['Tables']['letters']['Update'];

async function signedIn() {
  if (!isSupabaseConfigured()) return null;
  return getCurrentUser();
}

const isFrozen = (error: { code?: string; message?: string } | null) =>
  error?.code === '42501' && /opened/u.test(error.message ?? '');

async function templateIdFor(slug: string): Promise<string | null> {
  const supabase = await createSupabaseServerClient();
  const { data } = await supabase.from('templates').select('id').eq('slug', slug).maybeSingle();
  return data?.id ?? null;
}

// ── Create ───────────────────────────────────────────────────────────────────

export interface CreateDraftInput {
  templateSlug?: string;
  wax?: string;
  occasion?: string;
  occasionCustom?: string;
}

/**
 * Creates a draft with its first page. Called on the sender's first choice in
 * S01, never on page load, so visiting /create does not leave empty drafts.
 */
export async function createDraftAction(
  input: CreateDraftInput,
): Promise<StudioResult<{ id: string; version: number }>> {
  const user = await signedIn();
  if (!user) return failure('sessionExpired');
  if (!(await checkRateLimit(RATE_LIMITS.draftCreatePerUser, user.id)))
    return failure('rateLimited');

  const template = templateBySlug(input.templateSlug);
  const theme = parseThemeOverrides(
    themeOverridesSchema.safeParse({ wax: input.wax }).success ? { wax: input.wax } : {},
  );
  const templateId = await templateIdFor(template.slug);
  const occasion = isLetterOccasion(input.occasion) ? input.occasion : null;
  const custom = input.occasionCustom?.replace(/\s+/gu, ' ').trim().slice(0, 60) || null;

  const supabase = await createSupabaseServerClient();
  const { data, error } = await supabase
    .from('letters')
    .insert({
      owner_id: user.id,
      template_id: templateId,
      theme_overrides: theme,
      occasion: custom && !occasion ? 'custom' : occasion,
      occasion_custom: custom,
      current_step: 1,
    })
    .select('id, version')
    .single();
  if (error || !data) return failure('generic');

  const page = await supabase
    .from('letter_chapters')
    .insert({ letter_id: data.id, sort_order: 0, content: EMPTY_DOC });
  if (page.error) {
    await supabase.from('letters').delete().eq('id', data.id);
    return failure('generic');
  }
  return { ok: true, id: data.id, version: data.version };
}

// ── Autosave ─────────────────────────────────────────────────────────────────

/**
 * Saves the fields the sender changed since the last save. `version` is the
 * version the studio last saw: if the letter changed elsewhere since (another
 * tab, another device), nothing is written and the studio is told so, rather
 * than silently overwriting newer words.
 */
export async function saveDraftAction(
  letterId: string,
  version: number,
  patch: DraftPatch,
): Promise<StudioResult<{ version: number }>> {
  const user = await signedIn();
  if (!user) return failure('sessionExpired');
  const parsed = draftPatchSchema.safeParse(patch);
  if (!parsed.success || !Number.isInteger(version)) return failure('invalid');
  const p = parsed.data;

  const supabase = await createSupabaseServerClient();
  const current = await supabase
    .from('letters')
    .select('version, status, first_opened_at, current_step')
    .eq('id', letterId)
    .maybeSingle();
  if (current.error) return failure('generic');
  if (!current.data) return failure('notFound');
  if (current.data.status === 'revoked' || current.data.first_opened_at) return failure('frozen');
  if (current.data.version !== version)
    return failure('conflict', { version: current.data.version });

  const update: LetterUpdate = {};
  if (p.currentStep !== undefined) update.current_step = p.currentStep;
  if (p.occasion !== undefined) update.occasion = p.occasion;
  if (p.occasionCustom !== undefined) update.occasion_custom = p.occasionCustom;
  if (p.recipientName !== undefined) update.recipient_name = p.recipientName;
  if (p.senderName !== undefined) update.sender_display_name = p.senderName;
  if (p.signature !== undefined) update.signature = p.signature;
  if (p.deliveryChannel !== undefined) update.delivery_channel = p.deliveryChannel;
  if (p.recipientEmail !== undefined) update.recipient_email = p.recipientEmail;
  if (p.fontStyle !== undefined) update.font_style = p.fontStyle;
  if (p.theme !== undefined) update.theme_overrides = p.theme;
  if (p.expiryPolicy !== undefined) update.expiry_policy = p.expiryPolicy;
  if (p.notifyOnOpen !== undefined) update.notify_on_open = p.notifyOnOpen;
  if (p.templateSlug !== undefined) {
    const id = await templateIdFor(p.templateSlug);
    if (!id) return failure('invalid');
    update.template_id = id;
  }
  if (p.schedule !== undefined) {
    if (p.schedule === null) {
      update.scheduled_at = null;
      update.reveal_timezone = null;
    } else {
      const at = zonedToUtc(p.schedule, p.schedule.timeZone);
      if (!at) return failure('invalid');
      update.scheduled_at = at.toISOString();
      update.reveal_timezone = p.schedule.timeZone;
    }
  }
  // Every save writes the letter row, which bumps its version (trigger).
  if (Object.keys(update).length === 0) update.current_step = current.data.current_step;

  for (const page of p.pages ?? []) {
    const { error } = await supabase
      .from('letter_chapters')
      .update({ content: page.content })
      .eq('id', page.id)
      .eq('letter_id', letterId);
    if (error) return failure(isFrozen(error) ? 'frozen' : 'generic');
  }
  if (p.pages?.length) {
    // The dashboard names a letter by the first sentence of its first page.
    const first = await supabase
      .from('letter_chapters')
      .select('content')
      .eq('letter_id', letterId)
      .order('sort_order')
      .limit(1)
      .maybeSingle();
    if (!first.error && first.data) update.title = titleFromDoc(first.data.content as LetterDoc);
  }

  const { data, error } = await supabase
    .from('letters')
    .update(update)
    .eq('id', letterId)
    .eq('version', version)
    .select('version')
    .maybeSingle();
  if (error) return failure(isFrozen(error) ? 'frozen' : 'generic');
  if (!data) return failure('conflict');
  return { ok: true, version: data.version };
}

// ── Pages ────────────────────────────────────────────────────────────────────

export async function addPageAction(letterId: string): Promise<StudioResult<{ id: string }>> {
  const user = await signedIn();
  if (!user) return failure('sessionExpired');
  const supabase = await createSupabaseServerClient();
  const { data: pages, error } = await supabase
    .from('letter_chapters')
    .select('sort_order')
    .eq('letter_id', letterId)
    .order('sort_order', { ascending: false })
    .limit(1);
  if (error) return failure('generic');
  const next = pages.length ? pages[0]!.sort_order + 1 : 0;
  if (next >= PAGES_MAX) return failure('limit');
  const inserted = await supabase
    .from('letter_chapters')
    .insert({ letter_id: letterId, sort_order: next, content: EMPTY_DOC })
    .select('id')
    .single();
  if (inserted.error) return failure(isFrozen(inserted.error) ? 'frozen' : 'notFound');
  return { ok: true, id: inserted.data.id };
}

export async function removePageAction(letterId: string, pageId: string): Promise<StudioResult> {
  const user = await signedIn();
  if (!user) return failure('sessionExpired');
  const supabase = await createSupabaseServerClient();
  const { data: pages, error } = await supabase
    .from('letter_chapters')
    .select('id, sort_order')
    .eq('letter_id', letterId)
    .order('sort_order');
  if (error) return failure('generic');
  const index = pages.findIndex((p) => p.id === pageId);
  if (index === -1) return failure('notFound');
  if (pages.length === 1) return failure('invalid');

  const removed = await supabase
    .from('letter_chapters')
    .delete()
    .eq('id', pageId)
    .eq('letter_id', letterId);
  if (removed.error) return failure(isFrozen(removed.error) ? 'frozen' : 'generic');
  // Close the gap, lowest first, so no two pages ever share a position.
  for (const page of pages.slice(index + 1)) {
    const { error: moveError } = await supabase
      .from('letter_chapters')
      .update({ sort_order: page.sort_order - 1 })
      .eq('id', page.id);
    if (moveError) return failure('generic');
  }
  return { ok: true };
}

// ── Surprise (S06) ──────────────────────────────────────────────────────────

/** Saves the surprise, or removes it when `input` is null ("Syurprizsiz"). */
export async function saveSurpriseAction(
  letterId: string,
  input: SurpriseInput | null,
): Promise<StudioResult> {
  const user = await signedIn();
  if (!user) return failure('sessionExpired');
  const supabase = await createSupabaseServerClient();

  const letter = await supabase
    .from('letters')
    .select('reveal_timezone, first_opened_at')
    .eq('id', letterId)
    .maybeSingle();
  if (letter.error) return failure('generic');
  if (!letter.data) return failure('notFound');
  if (letter.data.first_opened_at) return failure('frozen');

  if (input === null) {
    const { error } = await supabase.from('letter_surprises').delete().eq('letter_id', letterId);
    return error ? failure('generic') : { ok: true };
  }

  const parsed = surpriseInputSchema.safeParse(input);
  if (!parsed.success) return failure('invalid');
  const s = parsed.data;
  const profile = await getOwnProfile(user.id);
  const timeZone = safeTimeZone(letter.data.reveal_timezone ?? profile?.timezone);
  const revealAt = s.reveal === 'at_time' && s.revealAt ? zonedToUtc(s.revealAt, timeZone) : null;
  const countdownTo = s.countdownTo
    ? zonedToUtc({ date: s.countdownTo, time: '00:00' }, timeZone)
    : null;

  const values = {
    kind: s.kind,
    content: s.content,
    reveal: s.reveal,
    reveal_at: revealAt?.toISOString() ?? null,
    countdown_to: countdownTo?.toISOString() ?? null,
    confirm_first: s.confirmFirst,
  };

  const existing = await supabase
    .from('letter_surprises')
    .select('id')
    .eq('letter_id', letterId)
    .maybeSingle();
  if (existing.error) return failure('generic');
  const { error } = existing.data
    ? await supabase.from('letter_surprises').update(values).eq('id', existing.data.id)
    : await supabase.from('letter_surprises').insert({ letter_id: letterId, ...values });
  if (error) return failure(isFrozen(error) ? 'frozen' : 'generic');
  return { ok: true };
}
