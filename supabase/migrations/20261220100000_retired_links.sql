-- ─────────────────────────────────────────────────────────────────────────────
-- Maktora · retired links (Phase 7)
--
-- A link that the sender closed must say so: D08 promises that recipients
-- "see that the letter no longer exists", and the recipient page has that
-- message ("Bu xat endi mavjud emas."). But a closed link's hash is erased
-- from its letter (revoke, new link) or goes with it (deleting the letter or
-- the account, retention), so the page could only answer "we could not find
-- this letter. Check the link was copied in full", which blames the reader.
--
-- This table keeps the SHA-256 of each link that stopped working, and when.
-- Nothing else: no letter, no owner, no recipient. The hash of a random 256-bit
-- token says nothing about anyone and cannot be turned back into a link. It is
-- filled by a trigger, so every way a link can close is covered, and read only
-- by the server (service role) when a link finds no letter.
-- ─────────────────────────────────────────────────────────────────────────────

create table public.retired_links (
  token_hash bytea primary key check (octet_length(token_hash) = 32),
  retired_at timestamptz not null default now()
);

alter table public.retired_links enable row level security;
-- No policies: browsers (anon, authenticated) can never read or write it.
revoke all on public.retired_links from public, anon, authenticated;
grant select, insert, delete on public.retired_links to service_role;

create function private.retire_letter_link()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.public_token_hash is not null
     and (tg_op = 'DELETE' or new.public_token_hash is distinct from old.public_token_hash) then
    insert into public.retired_links (token_hash)
    values (old.public_token_hash)
    on conflict (token_hash) do nothing;
  end if;
  return null;
end;
$$;

revoke execute on function private.retire_letter_link() from public, anon, authenticated;

create trigger letters_retire_link
  after update of public_token_hash or delete on public.letters
  for each row execute function private.retire_letter_link();
