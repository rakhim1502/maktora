-- ─────────────────────────────────────────────────────────────────────────────
-- Maktora · core schema
--
-- Tables, constraints, indexes and triggers. Access control (RLS, grants) is in
-- the next migration so it can be reviewed on its own. See docs/DATABASE.md.
--
-- Conventions
--   • UUID primary keys (gen_random_uuid), timestamptz everywhere.
--   • Free text has a length CHECK so the database is the last line of defence
--     even if an application check is bypassed.
--   • Everything a user owns cascades from auth.users, so deleting an account
--     deletes its data.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── Shared trigger functions ────────────────────────────────────────────────

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ── Enums ───────────────────────────────────────────────────────────────────

-- "scheduled" is not a status: a published letter whose scheduled_at is in the
-- future is scheduled. Deriving it avoids a status that drifts out of date.
-- Archiving is orthogonal (archived_at), so an archived letter keeps its state.
create type public.letter_status as enum ('draft', 'published', 'revoked');
create type public.lock_type as enum ('none', 'password', 'question');
create type public.media_type as enum ('photo', 'audio', 'video');
create type public.media_status as enum ('pending', 'ready', 'failed');
create type public.letter_event_type as enum (
  'seal_broken',
  'read_to_end',
  'photo_viewed',
  'audio_played',
  'video_played',
  'surprise_opened'
);

-- ── profiles ────────────────────────────────────────────────────────────────
-- One row per account, created by a trigger on auth.users (below).

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  display_name text check (char_length(display_name) between 1 and 80),
  avatar_url text check (char_length(avatar_url) <= 2048),
  locale text not null default 'uz' check (locale in ('uz', 'en')),
  timezone text not null default 'Asia/Tashkent' check (char_length(timezone) <= 64),
  signature_style text not null default 'script' check (signature_style in ('script', 'serif')),
  notify_on_open boolean not null default true,
  notify_on_reaction boolean not null default true,
  notify_product boolean not null default false,
  -- D8: how much the sender sees about openings. 'off' records nothing.
  analytics_level text not null default 'full' check (analytics_level in ('full', 'basic', 'off')),
  retention_policy text not null default 'never'
    check (retention_policy in ('never', 'one_year', 'after_open_30d')),
  hide_names_in_preview boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

-- ── templates ───────────────────────────────────────────────────────────────
-- Seeded from src/features/templates/catalog.ts. Display text is translated in
-- the app by slug; name/description here are the Uzbek originals for reference.

create table public.templates (
  id uuid primary key default gen_random_uuid(),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length(slug) <= 64),
  name text not null check (char_length(name) between 1 and 80),
  description text not null default '' check (char_length(description) <= 500),
  preview_image text check (char_length(preview_image) <= 2048),
  theme_config jsonb not null check (jsonb_typeof(theme_config) = 'object'),
  tier text not null check (tier in ('included', 'atelier')),
  occasions text[] not null default '{}',
  opening_style text not null check (opening_style in ('twoFolds', 'oneFold', 'ribbon')),
  is_active boolean not null default true,
  featured boolean not null default false,
  sort_order smallint not null default 0,
  created_at timestamptz not null default now()
);

-- At most one featured template ("Atelye tanlovi").
create unique index templates_one_featured on public.templates (featured) where featured;

-- ── letters ─────────────────────────────────────────────────────────────────

create table public.letters (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users (id) on delete cascade,
  status public.letter_status not null default 'draft',
  current_step smallint not null default 1 check (current_step between 1 and 10),

  -- Studio content (S01–S05). The letter body lives in letter_chapters.
  occasion text check (char_length(occasion) <= 40),
  occasion_custom text check (char_length(occasion_custom) <= 60),
  recipient_name text check (char_length(recipient_name) <= 80),
  recipient_email text check (char_length(recipient_email) <= 254),
  delivery_channel text not null default 'link' check (delivery_channel in ('link', 'email')),
  title text check (char_length(title) <= 120),
  signature text check (char_length(signature) <= 80),
  sender_display_name text check (char_length(sender_display_name) <= 80),
  font_style text not null default 'serif' check (font_style in ('serif', 'sans')),
  template_id uuid references public.templates (id) on delete set null,
  theme_overrides jsonb not null default '{}'
    check (jsonb_typeof(theme_overrides) = 'object' and pg_column_size(theme_overrides) <= 4096),

  -- Lock (S07). Hashes are Argon2id strings, written only by server code.
  lock_type public.lock_type not null default 'none',
  password_hash text check (char_length(password_hash) <= 512),
  lock_question text check (char_length(lock_question) <= 200),
  lock_hint text check (char_length(lock_hint) <= 200),

  -- Share link. Only the SHA-256 of the token is used for lookup; the token is
  -- also kept AES-256-GCM encrypted so the owner can copy the link again.
  public_token_hash bytea unique check (octet_length(public_token_hash) = 32),
  token_ciphertext text check (char_length(token_ciphertext) <= 512),

  -- Delivery and lifetime (S07).
  scheduled_at timestamptz,
  reveal_timezone text check (char_length(reveal_timezone) <= 64),
  expiry_policy text not null default 'never' check (expiry_policy in ('never', 'after_first_open_30d')),
  expires_at timestamptz,
  first_opened_at timestamptz,
  notify_on_open boolean not null default true,

  published_at timestamptz,
  revoked_at timestamptz,
  archived_at timestamptz,

  -- Optimistic concurrency for autosave: bumped by trigger on every update.
  version integer not null default 1,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),

  -- State invariants: a link exists exactly while a letter is published.
  constraint letters_published_has_link check (
    status <> 'published'
    or (public_token_hash is not null and token_ciphertext is not null and published_at is not null)
  ),
  constraint letters_unpublished_has_no_link check (
    status = 'published' or (public_token_hash is null and token_ciphertext is null)
  ),
  constraint letters_revoked_has_time check (status <> 'revoked' or revoked_at is not null),
  constraint letters_password_has_hash check (lock_type <> 'password' or password_hash is not null),
  constraint letters_question_has_text check (lock_type <> 'question' or lock_question is not null)
);

create index letters_owner_updated on public.letters (owner_id, updated_at desc);
create index letters_owner_status on public.letters (owner_id, status);
-- Reveal notifications: published letters still waiting for their moment.
create index letters_pending_reveal on public.letters (scheduled_at)
  where status = 'published' and scheduled_at is not null;

create function public.bump_letter_version()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.version := old.version + 1;
  new.updated_at := now();
  return new;
end;
$$;

create trigger letters_bump_version
before update on public.letters
for each row execute function public.bump_letter_version();

-- ── letter_chapters ─────────────────────────────────────────────────────────
-- The pages of a letter ("1-sahifa / 4"). `content` is the studio's restricted
-- document JSON, validated by Zod before it is written and rendered by React
-- components (never as HTML).

create table public.letter_chapters (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.letters (id) on delete cascade,
  title text check (char_length(title) <= 120),
  content jsonb not null default '{"type":"doc","content":[]}'
    check (jsonb_typeof(content) = 'object' and pg_column_size(content) <= 200000),
  sort_order smallint not null check (sort_order between 0 and 49),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint letter_chapters_order unique (letter_id, sort_order) deferrable initially deferred
);

create trigger letter_chapters_set_updated_at
before update on public.letter_chapters
for each row execute function public.set_updated_at();

-- ── letter_lock_answers ─────────────────────────────────────────────────────
-- Accepted answers to a secret question, each normalised then Argon2id-hashed.

create table public.letter_lock_answers (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.letters (id) on delete cascade,
  answer_hash text not null check (char_length(answer_hash) <= 512),
  created_at timestamptz not null default now()
);

create index letter_lock_answers_letter on public.letter_lock_answers (letter_id);

-- ── letter_media ────────────────────────────────────────────────────────────
-- Files live in the private `letter-media` bucket at
-- <owner_id>/<letter_id>/<media_id>.<ext>. A row is `pending` until the server
-- has checked the uploaded object's size and magic bytes.

create table public.letter_media (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.letters (id) on delete cascade,
  owner_id uuid not null references auth.users (id) on delete cascade,
  media_type public.media_type not null,
  storage_path text not null unique check (char_length(storage_path) <= 512),
  original_filename text check (char_length(original_filename) <= 255),
  mime_type text not null check (char_length(mime_type) <= 100),
  file_size bigint not null check (file_size > 0),
  width integer check (width > 0),
  height integer check (height > 0),
  duration_seconds numeric(7, 2) check (duration_seconds >= 0),
  caption text check (char_length(caption) <= 280),
  transcript text check (char_length(transcript) <= 5000),
  status public.media_status not null default 'pending',
  sort_order smallint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint letter_media_path_owner check (storage_path like owner_id::text || '/' || letter_id::text || '/%')
);

create index letter_media_letter on public.letter_media (letter_id, sort_order);

create trigger letter_media_set_updated_at
before update on public.letter_media
for each row execute function public.set_updated_at();

-- A media row must belong to the owner of its letter.
create function public.check_media_owner()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.letters l where l.id = new.letter_id and l.owner_id = new.owner_id
  ) then
    raise exception 'letter_media.owner_id must match the letter owner'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger letter_media_owner_matches
before insert or update of letter_id, owner_id on public.letter_media
for each row execute function public.check_media_owner();

-- ── letter_views / letter_events / letter_reactions ─────────────────────────
-- Written only by server code on the recipient's behalf. By design (D6, D8 and
-- the privacy page) no location, IP or device is ever stored.

create table public.letter_views (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.letters (id) on delete cascade,
  opened_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create index letter_views_letter on public.letter_views (letter_id, opened_at desc);

create table public.letter_events (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.letters (id) on delete cascade,
  view_id uuid references public.letter_views (id) on delete cascade,
  type public.letter_event_type not null,
  value jsonb not null default '{}'
    check (jsonb_typeof(value) = 'object' and pg_column_size(value) <= 1024),
  created_at timestamptz not null default now()
);

create index letter_events_letter on public.letter_events (letter_id, created_at desc);

create table public.letter_reactions (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null references public.letters (id) on delete cascade,
  reaction_type text not null check (char_length(reaction_type) between 1 and 40),
  message text check (char_length(message) <= 1000),
  created_at timestamptz not null default now()
);

create index letter_reactions_letter on public.letter_reactions (letter_id, created_at desc);

-- ── Entitlements (no payment code) ──────────────────────────────────────────
-- Prices and plan limits live in src/config/plans.ts. The database records only
-- what a user has: subscriptions and single-letter credits. Both are written by
-- server code (a future billing webhook), never by the user.

create table public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  plan_id text not null check (plan_id in ('maktubdosh', 'atelier')),
  status text not null check (status in ('active', 'trialing', 'past_due', 'canceled')),
  current_period_end timestamptz,
  provider text check (char_length(provider) <= 40),
  provider_ref text check (char_length(provider_ref) <= 255),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint subscriptions_provider_ref unique (provider, provider_ref)
);

create index subscriptions_user on public.subscriptions (user_id, status);

create trigger subscriptions_set_updated_at
before update on public.subscriptions
for each row execute function public.set_updated_at();

create table public.letter_credits (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('free_first', 'purchase', 'grant')),
  letter_id uuid references public.letters (id) on delete set null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  constraint letter_credits_consumed_together check ((letter_id is null) or (consumed_at is not null))
);

create index letter_credits_user on public.letter_credits (user_id) where consumed_at is null;
-- One free first letter per account, ever.
create unique index letter_credits_one_free on public.letter_credits (user_id) where source = 'free_first';

-- ── New account → profile + free first letter ───────────────────────────────

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_name text := left(nullif(btrim(meta ->> 'display_name'), ''), 80);
  v_locale text := case when meta ->> 'locale' in ('uz', 'en') then meta ->> 'locale' else 'uz' end;
  v_timezone text := meta ->> 'timezone';
begin
  if v_timezone is null
     or char_length(v_timezone) > 64
     or not exists (select 1 from pg_catalog.pg_timezone_names where name = v_timezone) then
    v_timezone := 'Asia/Tashkent';
  end if;

  insert into public.profiles (id, display_name, locale, timezone)
  values (new.id, v_name, v_locale, v_timezone);

  insert into public.letter_credits (user_id, source) values (new.id, 'free_first');
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- ── Rate limiting (fixed window, Postgres-backed) ───────────────────────────
-- Keys are hashed by the caller (no raw IPs or emails). Returns true when the
-- request is allowed. Callable only by the service role.

create table public.rate_limit_buckets (
  key text primary key check (char_length(key) <= 128),
  window_start timestamptz not null,
  count integer not null
);

create function public.rate_limit_hit(p_key text, p_limit integer, p_window_seconds integer)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_now timestamptz := now();
  v_count integer;
begin
  insert into public.rate_limit_buckets as b (key, window_start, count)
  values (p_key, v_now, 1)
  on conflict (key) do update
    set window_start = case
          when b.window_start <= v_now - make_interval(secs => p_window_seconds) then v_now
          else b.window_start
        end,
        count = case
          when b.window_start <= v_now - make_interval(secs => p_window_seconds) then 1
          else b.count + 1
        end
  returning count into v_count;

  return v_count <= p_limit;
end;
$$;

-- ── Email log ───────────────────────────────────────────────────────────────
-- What was sent and whether it worked. Never the content, never the address
-- (only its SHA-256, so support can match a complaint).

create table public.email_log (
  id uuid primary key default gen_random_uuid(),
  kind text not null check (char_length(kind) <= 40),
  to_hash text not null check (char_length(to_hash) = 64),
  provider text not null check (provider in ('resend', 'dev')),
  status text not null check (status in ('sent', 'not_sent', 'failed')),
  provider_message_id text check (char_length(provider_message_id) <= 255),
  error text check (char_length(error) <= 500),
  created_at timestamptz not null default now()
);

create index email_log_created on public.email_log (created_at desc);
