-- ─────────────────────────────────────────────────────────────────────────────
-- Maktora · dashboard (Phase 6)
--
-- 1. D7 "Rejalashtirilgan xat ochilishidan oldin eslatma": the sender's choice
--    and the server's record that the reminder went out.
-- 2. D6 "Qayerda ko‘proq to‘xtadi": time spent on each moment of the letter,
--    recorded only when the sender keeps full analytics (D8).
-- 3. Two-step sign-in (D8 "Ikki bosqichli kirish"): once an account has a
--    verified second factor, its data is reachable only from a session that
--    passed it (AAL2). Enforced here, in the database, so a session that only
--    knows the password cannot reach anything through the API either.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Reveal reminder ──────────────────────────────────────────────────────

alter table public.profiles
  add column notify_before_reveal boolean not null default false;

grant update (notify_before_reveal) on public.profiles to authenticated;

alter table public.letters
  add column reminder_sent_at timestamptz;

grant select (reminder_sent_at) on public.letters to authenticated;

create index letters_due_reminder on public.letters (scheduled_at)
  where status = 'published' and scheduled_at is not null and reminder_sent_at is null;

-- Housekeeping (retention, old drafts) looks letters up by these.
create index letters_opened_at on public.letters (first_opened_at)
  where first_opened_at is not null;
create index letters_drafts_updated on public.letters (updated_at)
  where status = 'draft';

-- ── 2. Time per moment ──────────────────────────────────────────────────────
-- value: { "stage": "<moment>", "seconds": <1..3600> }, checked by the server.

alter type public.letter_event_type add value if not exists 'stage_time';

-- ── 3. Two-step sign-in ─────────────────────────────────────────────────────
-- True when the request's session is good enough for this account: either the
-- account has no verified factor, or the session passed one (aal2). Reads
-- auth.mfa_factors, which API roles cannot, hence SECURITY DEFINER. It lives in
-- a schema the Data API does not expose, so it is not callable as an endpoint.

create schema if not exists private;
revoke all on schema private from public;
grant usage on schema private to authenticated;

create function private.mfa_satisfied()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce(auth.jwt() ->> 'aal', 'aal1') = 'aal2'
      or not exists (
        select 1 from auth.mfa_factors f
        where f.user_id = auth.uid() and f.status = 'verified'
      );
$$;

revoke execute on function private.mfa_satisfied() from public, anon;
grant execute on function private.mfa_satisfied() to authenticated;

-- RESTRICTIVE policies are ANDed with the owner policies above them: they can
-- only ever take access away. `(select …)` evaluates once per statement.

create policy "mfa: profiles" on public.profiles
  as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy "mfa: letters" on public.letters
  as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy "mfa: letter_chapters" on public.letter_chapters
  as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy "mfa: letter_media" on public.letter_media
  as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy "mfa: letter_surprises" on public.letter_surprises
  as restrictive for all to authenticated
  using ((select private.mfa_satisfied())) with check ((select private.mfa_satisfied()));
create policy "mfa: letter_views" on public.letter_views
  as restrictive for all to authenticated
  using ((select private.mfa_satisfied()));
create policy "mfa: letter_events" on public.letter_events
  as restrictive for all to authenticated
  using ((select private.mfa_satisfied()));
create policy "mfa: letter_reactions" on public.letter_reactions
  as restrictive for all to authenticated
  using ((select private.mfa_satisfied()));
create policy "mfa: subscriptions" on public.subscriptions
  as restrictive for all to authenticated
  using ((select private.mfa_satisfied()));
create policy "mfa: letter_credits" on public.letter_credits
  as restrictive for all to authenticated
  using ((select private.mfa_satisfied()));
create policy "mfa: letter media files" on storage.objects
  as restrictive for all to authenticated
  using (bucket_id <> 'letter-media' or (select private.mfa_satisfied()))
  with check (bucket_id <> 'letter-media' or (select private.mfa_satisfied()));
