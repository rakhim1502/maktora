-- ─────────────────────────────────────────────────────────────────────────────
-- Maktora · the owner's admin panel (/admin)
--
-- 1. A letter's link can be closed by Maktora (abuse). Its sender cannot give
--    it a new link until it is allowed again.
-- 2. admin_actions: what was done from the panel, append-only.
-- 3. Read functions for the panel's screens.
--
-- The privacy page promises "Biz xatlaringizni o‘qimaymiz". These functions
-- keep that promise in the database: they return counts, dates and states,
-- never a letter's title, words, recipient, question, files or replies.
--
-- Who is an admin is decided by server code (ADMIN_ACCOUNTS; see
-- src/features/admin/server/access.ts). Nothing here is reachable by browsers:
-- only the service role may call or read any of it.
-- ─────────────────────────────────────────────────────────────────────────────

-- ── 1. Closed by Maktora ────────────────────────────────────────────────────
-- No column grant to `authenticated`: owners neither read nor write it. The
-- constraint stops every way back to "published", server code included.

alter table public.letters
  add column closed_by_admin_at timestamptz,
  add constraint letters_closed_by_admin_has_no_link
    check (closed_by_admin_at is null or status <> 'published');

-- ── 2. What the admin did ───────────────────────────────────────────────────
-- Ids only (no names or addresses), and no foreign keys on the targets, so a
-- record outlives the account or letter it is about.

create table public.admin_actions (
  id uuid primary key default gen_random_uuid(),
  admin_id uuid references auth.users (id) on delete set null,
  action text not null check (action in (
    'block_account', 'unblock_account',
    'grant_letter', 'set_plan', 'end_plan',
    'close_letter', 'allow_letter'
  )),
  target_user uuid,
  target_letter uuid,
  detail jsonb not null default '{}'
    check (jsonb_typeof(detail) = 'object' and pg_column_size(detail) <= 1024),
  created_at timestamptz not null default now()
);

create index admin_actions_created on public.admin_actions (created_at desc);
create index admin_actions_user on public.admin_actions (target_user, created_at desc);

alter table public.admin_actions enable row level security;
-- No policies, and append-only even for the server.
revoke all on public.admin_actions from public, anon, authenticated, service_role;
grant select, insert on public.admin_actions to service_role;

-- ── 3. Reads ────────────────────────────────────────────────────────────────
-- SECURITY DEFINER because email, sign-in times and blocks live in auth.*.

create function public.admin_overview(p_days integer default 30, p_timezone text default 'Asia/Tashkent')
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with days as (
    select d::date as day
    from generate_series(
      (now() at time zone p_timezone)::date - (least(greatest(p_days, 1), 90) - 1),
      (now() at time zone p_timezone)::date,
      interval '1 day'
    ) d
  ),
  first_day as (select min(day)::timestamp at time zone p_timezone as at from days),
  joined as (
    select (created_at at time zone p_timezone)::date as day, count(*) as n
    from public.profiles where created_at >= (select at from first_day) group by 1
  ),
  sealed as (
    select (published_at at time zone p_timezone)::date as day, count(*) as n
    from public.letters where published_at >= (select at from first_day) group by 1
  ),
  opened as (
    select (first_opened_at at time zone p_timezone)::date as day, count(*) as n
    from public.letters where first_opened_at >= (select at from first_day) group by 1
  )
  select jsonb_build_object(
    'accounts', (select count(*) from public.profiles),
    'accountsWeek', (select count(*) from public.profiles where created_at > now() - interval '7 days'),
    'blocked', (select count(*) from auth.users where banned_until > now()),
    'drafts', (select count(*) from public.letters where status = 'draft'),
    'sealed', (select count(*) from public.letters where published_at is not null),
    'sealedWeek', (select count(*) from public.letters where published_at > now() - interval '7 days'),
    'scheduled', (select count(*) from public.letters where status = 'published' and scheduled_at > now()),
    'opened', (select count(*) from public.letters where first_opened_at is not null),
    'openedWeek', (select count(*) from public.letters where first_opened_at > now() - interval '7 days'),
    'replies', (select count(*) from public.letter_reactions),
    'mediaBytes', (select coalesce(sum(file_size), 0) from public.letter_media where status = 'ready'),
    'daily', (
      select jsonb_agg(jsonb_build_object(
        'day', d.day,
        'accounts', coalesce(j.n, 0),
        'sealed', coalesce(s.n, 0),
        'opened', coalesce(o.n, 0)
      ) order by d.day)
      from days d
      left join joined j using (day)
      left join sealed s using (day)
      left join opened o using (day)
    ),
    'messages', (
      select coalesce(jsonb_agg(jsonb_build_object('channel', channel, 'status', status, 'count', n)
        order by channel, status), '[]'::jsonb)
      from (
        select channel, status, count(*) as n from public.email_log
        where created_at > now() - interval '7 days' group by channel, status
      ) m
    )
  );
$$;

-- One page of accounts, newest first; or one account (p_user). The search is
-- plain text inside the name or the address, never a pattern.
create function public.admin_accounts(
  p_search text default '',
  p_user uuid default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  email text,
  display_name text,
  locale text,
  created_at timestamptz,
  last_sign_in_at timestamptz,
  banned_until timestamptz,
  has_telegram boolean,
  two_step boolean,
  drafts bigint,
  sealed bigint,
  opened bigint,
  media_bytes bigint,
  plan_id text,
  plan_until timestamptz,
  plan_provider text,
  unused_credits bigint,
  total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  with matching as (
    select p.id, u.email::text as email, p.display_name, p.locale, p.created_at,
           u.last_sign_in_at, u.banned_until, count(*) over () as total
    from public.profiles p
    join auth.users u on u.id = p.id
    where (p_user is null or p.id = p_user)
      and (coalesce(p_search, '') = ''
        or position(lower(p_search) in lower(coalesce(p.display_name, ''))) > 0
        or position(lower(p_search) in lower(coalesce(u.email::text, ''))) > 0)
    order by p.created_at desc, p.id
    limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0)
  )
  select m.id, m.email, m.display_name, m.locale, m.created_at, m.last_sign_in_at, m.banned_until,
    exists (select 1 from public.telegram_accounts t where t.user_id = m.id),
    exists (select 1 from auth.mfa_factors f where f.user_id = m.id and f.status = 'verified'),
    l.drafts, l.sealed, l.opened,
    (select coalesce(sum(file_size), 0)::bigint from public.letter_media f where f.owner_id = m.id),
    s.plan_id, s.current_period_end, s.provider,
    (select count(*) from public.letter_credits c where c.user_id = m.id and c.consumed_at is null),
    m.total
  from matching m
  cross join lateral (
    select count(*) filter (where status = 'draft') as drafts,
           count(*) filter (where published_at is not null) as sealed,
           count(*) filter (where first_opened_at is not null) as opened
    from public.letters where owner_id = m.id
  ) l
  -- The plan that counts, chosen as in features/billing/entitlements.ts.
  left join lateral (
    select plan_id, current_period_end, provider
    from public.subscriptions
    where user_id = m.id and status in ('active', 'trialing')
      and (current_period_end is null or current_period_end > now())
    order by (plan_id = 'atelier') desc, created_at desc
    limit 1
  ) s on true
  order by m.created_at desc, m.id;
$$;

-- One page of letters as facts about them: whose, when, in what state.
create function public.admin_letters(
  p_filter text default 'all',
  p_owner uuid default null,
  p_letter uuid default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table (
  id uuid,
  owner_id uuid,
  owner_name text,
  owner_email text,
  status public.letter_status,
  created_at timestamptz,
  published_at timestamptz,
  scheduled_at timestamptz,
  expires_at timestamptz,
  first_opened_at timestamptz,
  closed_by_admin_at timestamptz,
  lock_type public.lock_type,
  media_count bigint,
  total bigint
)
language sql
stable
security definer
set search_path = ''
as $$
  select l.id, l.owner_id, p.display_name, u.email::text, l.status, l.created_at, l.published_at,
    l.scheduled_at, l.expires_at, l.first_opened_at, l.closed_by_admin_at, l.lock_type,
    (select count(*) from public.letter_media m where m.letter_id = l.id and m.status = 'ready'),
    count(*) over ()
  from public.letters l
  join auth.users u on u.id = l.owner_id
  left join public.profiles p on p.id = l.owner_id
  where (p_owner is null or l.owner_id = p_owner)
    and (p_letter is null or l.id = p_letter)
    and case p_filter
      when 'sealed' then l.status = 'published'
      when 'opened' then l.first_opened_at is not null
      when 'closed' then l.closed_by_admin_at is not null
      else true
    end
  order by coalesce(l.published_at, l.created_at) desc, l.id
  limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
$$;

revoke execute on function public.admin_overview(integer, text) from public, anon, authenticated;
revoke execute on function public.admin_accounts(text, uuid, integer, integer) from public, anon, authenticated;
revoke execute on function public.admin_letters(text, uuid, uuid, integer, integer) from public, anon, authenticated;
grant execute on function public.admin_overview(integer, text) to service_role;
grant execute on function public.admin_accounts(text, uuid, integer, integer) to service_role;
grant execute on function public.admin_letters(text, uuid, uuid, integer, integer) to service_role;
