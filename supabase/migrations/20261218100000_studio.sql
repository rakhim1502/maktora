-- ─────────────────────────────────────────────────────────────────────────────
-- Maktora · letter studio (Phase 4)
--
-- 1. Link expiry choices exactly as S07 offers them.
-- 2. Recipient email delivery bookkeeping (server-written).
-- 3. letter_surprises: the hidden extra of S06.
-- 4. A letter is frozen once its recipient has opened it ("you can change
--    everything until she breaks the seal", S09).
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Link expiry (S07 "Havola muddati") ───────────────────────────────────
--   never             the link works until the owner revokes it
--   after_first_open  the link closes 24 hours after the first opening, so the
--                     recipient can still finish reading or reload
--   after_30_days     the link closes 30 days after the letter becomes readable

alter table public.letters drop constraint if exists letters_expiry_policy_check;
update public.letters set expiry_policy = 'after_first_open' where expiry_policy = 'after_first_open_30d';
alter table public.letters
  add constraint letters_expiry_policy_check
  check (expiry_policy in ('never', 'after_first_open', 'after_30_days'));

-- ── 2. Delivery by email (S02 "Email orqali yuboring") ──────────────────────
-- delivered_at: when the recipient's email was sent, at sealing or, for a
-- scheduled letter, at its opening time. reveal_notified_at: when the sender
-- was told their scheduled letter has opened. Both written by server code.

alter table public.letters
  add column delivered_at timestamptz,
  add column delivery_attempts smallint not null default 0 check (delivery_attempts between 0 and 20),
  add column reveal_notified_at timestamptz;

create index letters_due_reveal_notice on public.letters (scheduled_at)
  where status = 'published' and scheduled_at is not null and reveal_notified_at is null;

create index letters_due_delivery on public.letters (scheduled_at)
  where status = 'published' and delivery_channel = 'email' and delivered_at is null;

grant select (delivered_at, reveal_notified_at) on public.letters to authenticated;

-- ── 3. Surprises (S06) ──────────────────────────────────────────────────────
-- One per letter. Kept permissive while drafting (the studio autosaves
-- half-filled forms); completeness is checked when the letter is sealed.

create type public.surprise_kind as enum (
  'inner_envelope',  -- "Kichik ichki konvert"
  'hidden_page',     -- "Yashirin so‘nggi sahifa"
  'scratch',         -- "Qirib ochiladigan"
  'gift_code',       -- "Sovg‘a yoki vaucher kodi"
  'countdown'        -- "Teskari sanoq"
);

create type public.surprise_reveal as enum ('after_letter', 'after_photos', 'at_time');

create table public.letter_surprises (
  id uuid primary key default gen_random_uuid(),
  letter_id uuid not null unique references public.letters (id) on delete cascade,
  kind public.surprise_kind not null,
  content text not null default '' check (char_length(content) <= 140),
  reveal public.surprise_reveal not null default 'after_letter',
  reveal_at timestamptz,
  countdown_to timestamptz,
  confirm_first boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger letter_surprises_set_updated_at
before update on public.letter_surprises
for each row execute function public.set_updated_at();

alter table public.letter_surprises enable row level security;
revoke all on public.letter_surprises from anon, authenticated;
grant all on public.letter_surprises to service_role;

grant select on public.letter_surprises to authenticated;
grant insert (letter_id, kind, content, reveal, reveal_at, countdown_to, confirm_first)
  on public.letter_surprises to authenticated;
grant update (kind, content, reveal, reveal_at, countdown_to, confirm_first)
  on public.letter_surprises to authenticated;
grant delete on public.letter_surprises to authenticated;

create policy "letter_surprises: owner reads" on public.letter_surprises
  for select to authenticated using (
    exists (select 1 from public.letters l where l.id = letter_id and l.owner_id = (select auth.uid()))
  );
create policy "letter_surprises: owner inserts" on public.letter_surprises
  for insert to authenticated with check (
    exists (select 1 from public.letters l where l.id = letter_id and l.owner_id = (select auth.uid()))
  );
create policy "letter_surprises: owner updates" on public.letter_surprises
  for update to authenticated
  using (exists (select 1 from public.letters l where l.id = letter_id and l.owner_id = (select auth.uid())))
  with check (exists (select 1 from public.letters l where l.id = letter_id and l.owner_id = (select auth.uid())));
create policy "letter_surprises: owner deletes" on public.letter_surprises
  for delete to authenticated using (
    exists (select 1 from public.letters l where l.id = letter_id and l.owner_id = (select auth.uid()))
  );

-- ── 4. Frozen once opened ───────────────────────────────────────────────────
-- After the first opening, the letter's content cannot change for anyone but
-- the server (service role, e.g. revoking or archiving through the dashboard).
-- The owner may still archive it and change their own notification choice.

create function public.letters_frozen_after_open()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if old.first_opened_at is null or current_user = 'service_role' then
    return new;
  end if;
  if (to_jsonb(new) - array['archived_at', 'notify_on_open', 'version', 'updated_at'])
     is distinct from (to_jsonb(old) - array['archived_at', 'notify_on_open', 'version', 'updated_at']) then
    raise exception 'this letter has been opened and can no longer be changed'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger letters_frozen_after_open
before update on public.letters
for each row execute function public.letters_frozen_after_open();

-- Children of an opened letter (pages, media, surprise) are frozen too.
create function public.letter_child_frozen_after_open()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_letter uuid := case when tg_op = 'DELETE' then old.letter_id else new.letter_id end;
begin
  if current_user = 'service_role' then
    return coalesce(new, old);
  end if;
  if exists (select 1 from public.letters l where l.id = v_letter and l.first_opened_at is not null) then
    raise exception 'this letter has been opened and can no longer be changed'
      using errcode = '42501';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger letter_chapters_frozen_after_open
before insert or update or delete on public.letter_chapters
for each row execute function public.letter_child_frozen_after_open();

create trigger letter_media_frozen_after_open
before insert or update or delete on public.letter_media
for each row execute function public.letter_child_frozen_after_open();

create trigger letter_surprises_frozen_after_open
before insert or update or delete on public.letter_surprises
for each row execute function public.letter_child_frozen_after_open();

-- The trigger functions are not callable directly.
revoke execute on function public.letters_frozen_after_open() from public, anon, authenticated;
revoke execute on function public.letter_child_frozen_after_open() from public, anon, authenticated;
