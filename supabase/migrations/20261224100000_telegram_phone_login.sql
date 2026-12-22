-- "Telegram orqali kirish" by phone number and a code from the Maktora bot.
--
-- 1. The site takes the phone number and makes a request here; the browser
--    keeps a secret for it in an httpOnly cookie (only its hash is stored).
-- 2. The person opens the bot with the request's start token
--    (t.me/<bot>?start=<token>) and shares their own contact. The bot checks
--    the number against the one typed on the site and sends a 6-digit code.
-- 3. The code typed on the site, in the same browser, signs them in.
--
-- The phone number itself is never stored: only an HMAC of it, for the
-- comparison, deleted with the request. Requests live 15 minutes; the daily
-- housekeeping job removes old ones. Server only.

create table public.telegram_logins (
  id uuid primary key default gen_random_uuid(),
  -- SHA-256 of the secret in the browser's cookie.
  browser_hash text not null check (char_length(browser_hash) = 64),
  -- In the t.me link; base64url, Telegram allows up to 64 characters.
  start_token text not null unique check (start_token ~ '^[A-Za-z0-9_-]{16,64}$'),
  -- HMAC-SHA256 of the number's digits (key derived from TOKEN_ENCRYPTION_KEY).
  phone_hash text not null check (char_length(phone_hash) = 64),
  intent text not null check (intent in ('signIn', 'link')),
  -- For 'link': the signed-in account that asked.
  user_id uuid references auth.users (id) on delete cascade,
  next_path text not null default '/dashboard' check (char_length(next_path) <= 512),
  locale text not null default 'uz' check (locale in ('uz', 'en')),
  -- Set when the person opens the bot with the start token.
  telegram_id bigint check (telegram_id > 0),
  display_name text check (char_length(display_name) <= 128),
  -- SHA-256 of "<id>:<code>", set when the bot sends a code.
  code_hash text check (char_length(code_hash) = 64),
  code_expires_at timestamptz,
  codes_sent smallint not null default 0 check (codes_sent >= 0),
  attempts smallint not null default 0 check (attempts >= 0),
  used_at timestamptz,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default now() + interval '15 minutes',
  constraint telegram_logins_link_has_user check ((intent = 'link') = (user_id is not null))
);

create index telegram_logins_telegram_idx
  on public.telegram_logins (telegram_id, created_at desc)
  where telegram_id is not null;
create index telegram_logins_expires_idx on public.telegram_logins (expires_at);

alter table public.telegram_logins enable row level security;
-- No policies: only the service role (server code) reads or writes it.
revoke all on public.telegram_logins from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_logins to service_role;

comment on table public.telegram_logins is
  'Pending "sign in with Telegram" requests (phone number + bot code). Server only; 15 minutes.';
