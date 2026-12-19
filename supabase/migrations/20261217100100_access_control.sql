-- ─────────────────────────────────────────────────────────────────────────────
-- Maktora · access control
--
-- Two layers, both enforced by Postgres:
--   1. Table and COLUMN privileges decide what each role may touch at all.
--      Supabase grants everything in `public` to `anon` and `authenticated` by
--      default, so we revoke first and grant back only what the app needs.
--   2. Row Level Security decides WHICH rows: a user only ever sees their own.
--
-- Roles
--   anon           visitors, including letter recipients: templates only.
--   authenticated  signed-in senders: their own rows, minus secret columns.
--   service_role   server code only (never the browser). Bypasses RLS; used for
--                  recipient access by token hash, publishing, uploads, jobs.
--
-- Recipients never query the database directly. /letter/[token] is served by
-- server code that checks the token hash and every access rule first.
-- ─────────────────────────────────────────────────────────────────────────────

-- Nothing new in `public` is exposed to the API unless a migration grants it.
alter default privileges in schema public revoke all on tables from anon, authenticated;
alter default privileges in schema public revoke all on sequences from anon, authenticated;
alter default privileges in schema public revoke execute on functions from public, anon, authenticated;

revoke all on all tables in schema public from anon, authenticated;
revoke all on all sequences in schema public from anon, authenticated;
revoke execute on all functions in schema public from public, anon, authenticated;

grant all on all tables in schema public to service_role;
grant execute on function public.rate_limit_hit(text, integer, integer) to service_role;

-- ── RLS on every table ──────────────────────────────────────────────────────

alter table public.profiles enable row level security;
alter table public.templates enable row level security;
alter table public.letters enable row level security;
alter table public.letter_chapters enable row level security;
alter table public.letter_lock_answers enable row level security;
alter table public.letter_media enable row level security;
alter table public.letter_views enable row level security;
alter table public.letter_events enable row level security;
alter table public.letter_reactions enable row level security;
alter table public.subscriptions enable row level security;
alter table public.letter_credits enable row level security;
alter table public.rate_limit_buckets enable row level security;
alter table public.email_log enable row level security;

-- `(select auth.uid())` is evaluated once per statement instead of per row.

-- ── profiles: read and edit your own ────────────────────────────────────────
-- Rows are created by the auth trigger and deleted with the account.

grant select on public.profiles to authenticated;
grant update (
  display_name, avatar_url, locale, timezone, signature_style,
  notify_on_open, notify_on_reaction, notify_product,
  analytics_level, retention_policy, hide_names_in_preview
) on public.profiles to authenticated;

create policy "profiles: owner reads" on public.profiles
  for select to authenticated using (id = (select auth.uid()));
create policy "profiles: owner updates" on public.profiles
  for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

-- ── templates: public catalogue, active rows only ───────────────────────────

grant select on public.templates to anon, authenticated;

create policy "templates: anyone reads active" on public.templates
  for select to anon, authenticated using (is_active);

-- ── letters ─────────────────────────────────────────────────────────────────
-- Owners read every column EXCEPT the link and lock secrets, which never leave
-- the server. Status, links, locks and publication dates change only through
-- server actions (service role) that check ownership and entitlements first.

grant select (
  id, owner_id, status, current_step,
  occasion, occasion_custom, recipient_name, recipient_email, delivery_channel,
  title, signature, sender_display_name, font_style, template_id, theme_overrides,
  lock_type, lock_question, lock_hint,
  scheduled_at, reveal_timezone, expiry_policy, expires_at, first_opened_at, notify_on_open,
  published_at, revoked_at, archived_at, version, created_at, updated_at
) on public.letters to authenticated;

grant insert (
  owner_id, current_step,
  occasion, occasion_custom, recipient_name, recipient_email, delivery_channel,
  title, signature, sender_display_name, font_style, template_id, theme_overrides,
  scheduled_at, reveal_timezone, expiry_policy, notify_on_open
) on public.letters to authenticated;

grant update (
  current_step,
  occasion, occasion_custom, recipient_name, recipient_email, delivery_channel,
  title, signature, sender_display_name, font_style, template_id, theme_overrides,
  scheduled_at, reveal_timezone, expiry_policy, notify_on_open,
  archived_at
) on public.letters to authenticated;

grant delete on public.letters to authenticated;

create policy "letters: owner reads" on public.letters
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "letters: owner creates drafts" on public.letters
  for insert to authenticated with check (owner_id = (select auth.uid()) and status = 'draft');
create policy "letters: owner updates" on public.letters
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "letters: owner deletes" on public.letters
  for delete to authenticated using (owner_id = (select auth.uid()));

-- ── letter_chapters: through the parent letter ──────────────────────────────

grant select on public.letter_chapters to authenticated;
grant insert (letter_id, title, content, sort_order) on public.letter_chapters to authenticated;
grant update (title, content, sort_order) on public.letter_chapters to authenticated;
grant delete on public.letter_chapters to authenticated;

create policy "letter_chapters: owner reads" on public.letter_chapters
  for select to authenticated using (
    exists (select 1 from public.letters l where l.id = letter_id and l.owner_id = (select auth.uid()))
  );
create policy "letter_chapters: owner inserts" on public.letter_chapters
  for insert to authenticated with check (
    exists (select 1 from public.letters l where l.id = letter_id and l.owner_id = (select auth.uid()))
  );
create policy "letter_chapters: owner updates" on public.letter_chapters
  for update to authenticated
  using (exists (select 1 from public.letters l where l.id = letter_id and l.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.letters l where l.id = letter_id and l.owner_id = (select auth.uid())));
create policy "letter_chapters: owner deletes" on public.letter_chapters
  for delete to authenticated using (
    exists (select 1 from public.letters l where l.id = letter_id and l.owner_id = (select auth.uid()))
  );

-- ── letter_lock_answers: server only (no grants, no policies) ───────────────

-- ── letter_media ────────────────────────────────────────────────────────────
-- Rows are created by the upload flow (server) once the type and size are
-- known; owners can caption, reorder and delete their own.

grant select on public.letter_media to authenticated;
grant update (caption, transcript, sort_order) on public.letter_media to authenticated;
grant delete on public.letter_media to authenticated;

create policy "letter_media: owner reads" on public.letter_media
  for select to authenticated using (owner_id = (select auth.uid()));
create policy "letter_media: owner updates" on public.letter_media
  for update to authenticated
  using (owner_id = (select auth.uid())) with check (owner_id = (select auth.uid()));
create policy "letter_media: owner deletes" on public.letter_media
  for delete to authenticated using (owner_id = (select auth.uid()));

-- ── Recipient activity: owners read, server writes ──────────────────────────

grant select on public.letter_views, public.letter_events, public.letter_reactions to authenticated;

create policy "letter_views: owner reads" on public.letter_views
  for select to authenticated using (
    exists (select 1 from public.letters l where l.id = letter_id and l.owner_id = (select auth.uid()))
  );
create policy "letter_events: owner reads" on public.letter_events
  for select to authenticated using (
    exists (select 1 from public.letters l where l.id = letter_id and l.owner_id = (select auth.uid()))
  );
create policy "letter_reactions: owner reads" on public.letter_reactions
  for select to authenticated using (
    exists (select 1 from public.letters l where l.id = letter_id and l.owner_id = (select auth.uid()))
  );

-- ── Entitlements: owners read, server writes ────────────────────────────────

grant select on public.subscriptions, public.letter_credits to authenticated;

create policy "subscriptions: owner reads" on public.subscriptions
  for select to authenticated using (user_id = (select auth.uid()));
create policy "letter_credits: owner reads" on public.letter_credits
  for select to authenticated using (user_id = (select auth.uid()));

-- ── rate_limit_buckets, email_log: server only (no grants, no policies) ─────
