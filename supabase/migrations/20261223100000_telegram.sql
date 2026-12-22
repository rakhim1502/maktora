-- ─────────────────────────────────────────────────────────────────────────────
-- Maktora · Telegram sign-in and notifications
--
-- "Telegram orqali davom etish" uses Telegram's OpenID Connect login. Telegram
-- gives no email, so an account made this way carries a placeholder address
-- under `telegram.maktora.invalid` (see src/features/auth/telegram-identity.ts)
-- and is found by its Telegram id, kept here. An account made with email can
-- link Telegram later in the settings.
--
-- Kept: the Telegram user id (needed to recognise the person and to message
-- them through the bot) and the name Telegram reports. Not kept: username,
-- photo, phone number.
--
-- Server only, like retired_links: browsers never read or write it. The
-- settings page reads the signed-in user's own row through server code.
-- ─────────────────────────────────────────────────────────────────────────────

create table public.telegram_accounts (
  user_id uuid primary key references auth.users (id) on delete cascade,
  telegram_id bigint not null unique check (telegram_id > 0),
  display_name text check (char_length(display_name) <= 128),
  -- False once the Bot API refuses to deliver (the person blocked the bot or
  -- never let it write); true again after a message goes through.
  messages_allowed boolean not null default true,
  linked_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger telegram_accounts_set_updated_at
before update on public.telegram_accounts
for each row execute function public.set_updated_at();

alter table public.telegram_accounts enable row level security;
-- No policies: only the service role (server code) can touch it.
revoke all on public.telegram_accounts from public, anon, authenticated;
grant select, insert, update, delete on public.telegram_accounts to service_role;

-- ── Where the sender's notifications go ─────────────────────────────────────
-- 'telegram' needs a linked Telegram account; the server falls back to email
-- (when there is a real address) if the bot cannot deliver.

alter table public.profiles
  add column notify_channel text not null default 'email'
    check (notify_channel in ('email', 'telegram'));

grant update (notify_channel) on public.profiles to authenticated;

-- ── The send log covers Telegram messages too ───────────────────────────────
-- Same rules as for email: kind, a hash of the recipient (here the Telegram
-- id), provider and outcome. Never the content.

alter table public.email_log
  add column channel text not null default 'email' check (channel in ('email', 'telegram'));

alter table public.email_log drop constraint email_log_provider_check;
alter table public.email_log
  add constraint email_log_provider_check check (provider in ('resend', 'dev', 'telegram'));
