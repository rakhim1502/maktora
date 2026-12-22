# Database

Postgres on Supabase Cloud. The schema lives in [`supabase/migrations/`](../supabase/migrations/)
and is applied with `pnpm dlx supabase db push` (see the README). The same
migrations are applied to an in-memory Postgres (PGlite) by `pnpm test`, which
checks every access rule described here.

| Migration                | Contents                                                    |
| ------------------------ | ----------------------------------------------------------- |
| `…100000_core_schema`    | Types, tables, constraints, indexes, triggers, sign-up hook |
| `…100100_access_control` | Grants and Row Level Security policies                      |
| `…100200_storage`        | The private `letter-media` bucket and its policies          |
| `…100300_seed_templates` | The eight templates, generated from the template catalogue  |

Every primary key is a UUID (`gen_random_uuid()`), every timestamp is
`timestamptz`, and every child row is deleted with its parent (`on delete cascade`).

## Tables

```
auth.users ─1:1─ profiles
     │
     ├─1:n─ letters ─┬─1:n─ letter_chapters
     │               ├─1:n─ letter_media        (owner_id repeated, see below)
     │               ├─1:n─ letter_lock_answers (server only)
     │               ├─1:n─ letter_views ─1:n─ letter_events
     │               └─1:n─ letter_reactions
     ├─1:n─ subscriptions
     └─1:n─ letter_credits ─0:1─ letters

templates ─1:n─ letters
rate_limit_buckets, email_log   (server only, not linked to users)
admin_actions                   (server only, append-only)
```

### profiles

One row per account, created by the `on_auth_user_created` trigger from the
sign-up metadata (name, language, time zone). An invalid time zone falls back to
`Asia/Tashkent`. It holds the settings from the design (S1–S2): language, time
zone, signature style, notification switches, analytics level, retention policy,
and "hide names in previews".

### templates

The envelope designs: `slug`, `name`, `description`, `preview_image`,
`theme_config` (colours, paper, wax, ribbon, motif), `tier`, `occasions`,
`opening_style`, `is_active`, `featured` (at most one), `sort_order`. Readable
by anyone while active; written only by migrations.

### letters

| Group     | Columns                                                                                                                                                                                             |
| --------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Studio    | `occasion`, `occasion_custom`, `recipient_name`, `recipient_email`, `delivery_channel`, `title`, `signature`, `sender_display_name`, `font_style`, `template_id`, `theme_overrides`, `current_step` |
| Lock      | `lock_type` (`none`/`password`/`question`), `password_hash`, `lock_question`, `lock_hint`                                                                                                           |
| Link      | `public_token_hash` (SHA-256, 32 bytes, unique), `token_ciphertext` (AES-GCM, so the owner can copy the link again)                                                                                 |
| Timing    | `scheduled_at`, `reveal_timezone`, `expiry_policy` (`never`/`after_first_open`/`after_30_days`), `expires_at`, `first_opened_at`                                                                    |
| Lifecycle | `status` (`draft`/`published`/`revoked`), `published_at`, `revoked_at`, `archived_at`, `version`                                                                                                    |

The letter's text is not a column. It is its chapters: chapter 0 is the main
page, and further chapters are the extra pages.

**Statuses.** A letter is stored as `draft`, `published` or `revoked`. The
dashboard's other states are derived from these: _scheduled_ means published
with a future `scheduled_at`; _opened_ means `first_opened_at` is set;
_archived_ means `archived_at` is set, whatever the status.

Constraints keep the link consistent even for server code:

- a published letter has a token hash and a publication time;
- a draft has neither a token hash nor a stored token;
- a revoked letter has a revocation time;
- a password lock has a password hash; a question lock has a question.

`version` increases on every update. The studio sends the version it loaded,
so an autosave from a stale tab cannot overwrite newer work.

**Link expiry** (S07 "Havola muddati"): `never` keeps the link until the owner
revokes it; `after_first_open` closes it 24 hours after the first opening, so
the recipient can still finish reading or reload; `after_30_days` closes it 30
days after the letter becomes readable (its reveal time, or sealing if it has
none). A plan's link lifetime, when it has one, applies as well; the earlier
date wins.

**Email delivery** (server-written): `delivered_at` is when the recipient's
email was accepted by the provider; `delivery_attempts` counts failed sends
(the scheduled job stops after 5); `reveal_notified_at` is when the sender was
told their scheduled letter has opened.

**Frozen once opened.** After `first_opened_at` is set, a trigger refuses any
change to the letter's content by its owner, and so do triggers on its pages,
media and surprise (SQLSTATE 42501, "letter already opened"). The owner can
still archive it and change their notification choice; the server (service
role) can still revoke it. A sealed letter that has not been opened stays
editable, as S09 promises.

### letter_chapters

`title`, `content` (the studio's restricted document JSON, at most 200 kB,
rendered by React components and never as HTML), `sort_order` 0–49. The order is
unique per letter but checked at commit, so chapters can be reordered in one
transaction.

### letter_media

`media_type` (`photo`/`audio`/`video`), `storage_path`, `original_filename`,
`mime_type`, `file_size`, `width`, `height`, `duration_seconds`, `caption`,
`transcript`, `status` (`pending`/`ready`/`failed`), `sort_order`.

`owner_id` repeats the letter's owner so storage and media checks need no join.
A trigger refuses a row whose `owner_id` differs from the letter's owner, and a
check requires `storage_path` to start with `<owner_id>/<letter_id>/`.

### letter_surprises

The hidden extra of S06, at most one per letter: `kind` (`inner_envelope`,
`hidden_page`, `scratch`, `gift_code`, `countdown`), `content` (text, at most
2,000 characters), `reveal` (`after_letter`, `after_photos`, `at_time`),
`reveal_at`, `countdown_to` and `confirm_first`. Drafts may be half-filled
(the studio autosaves); completeness is checked when the letter is sealed.
Owner-only RLS, like the pages.

### letter_lock_answers

Hashes of the accepted answers for a question lock. Never readable by users.

### letter_views, letter_events, letter_reactions

A view records only **when** a letter was opened. There is no device, browser,
IP address or location column, because the design and the privacy page promise
that none is recorded. (The original specification allowed an optional
`device_category`; it was left out for that reason.) Events record what was
opened inside the letter (seal broken, read to the end, photo, audio, video,
surprise). Reactions hold the recipient's reaction and optional reply.

Recipients have no session, so these rows are written by the recipient Server
Actions with the service role, after the link has passed every access check:
a view when the words are first shown (not when the sender has analytics off,
and never for the sender's own visits), events only with full analytics and
only for a view of the same letter, and reactions with the message trimmed to
1,000 characters. The first opening also sets `letters.first_opened_at` (once,
guarded by `first_opened_at is null`), which freezes the letter and starts an
"after first open" expiry.

Moment times: with full analytics, the recipient's page also records a
`stage_time` event (`{ stage, seconds }`, capped) when they leave a moment
(the letter, photos, voice, surprise, signature), for D6's "where they
lingered". Nothing else about the visit is kept.

### subscriptions, letter_credits

The entitlement records. Payment is not implemented yet, so nothing creates a
subscription. A credit is one publishable letter; each account receives one
`free_first` credit at sign-up, at most one ever (unique index). See
[ARCHITECTURE.md](ARCHITECTURE.md#plans-and-entitlements).

### rate_limit_buckets, email_log

Server-only bookkeeping. Rate-limit keys are HMAC pseudonyms, never raw IPs or
addresses. The email log stores the kind, a hash of the recipient address, the
provider, the outcome and the provider's message id. It never stores the address
or the content.

### telegram_accounts

One row per account that uses Telegram: `user_id` (primary key, deleted with
the account), `telegram_id` (unique), `display_name`, `messages_allowed`
(false once Telegram reports the bot blocked), `linked_at`, `updated_at`.
Server only: RLS on, no policies, no grants to `anon` or `authenticated`.

`profiles.notify_channel` (`email` | `telegram`, default `email`) says where
notifications go first; users may update it. `email_log.channel` records which
channel a message went by (`provider` may now be `telegram`).

### retired_links

The SHA-256 of every link that stopped working (`token_hash`, primary key) and
when (`retired_at`). Nothing else: no letter, owner or recipient. A trigger on
`letters` fills it whenever a link hash is replaced or erased, or a letter with
a link is deleted, so revoking, a new link, deleting a letter or an account,
and retention are all covered. The recipient page reads it only when a link
finds no letter, to show "Bu xat endi mavjud emas." instead of "not found".
Server only: no grants to `anon` or `authenticated`.

## Access control

Two layers, both required:

1. **Grants.** Supabase's default "everything to `anon` and `authenticated`" is
   revoked for existing and future objects. Each role is then granted only the
   tables, and the **columns**, it needs.
2. **Row Level Security** on every table decides which rows.

| Table                                              | `anon`      | `authenticated` (own rows only)                                                                 |
| -------------------------------------------------- | ----------- | ----------------------------------------------------------------------------------------------- |
| profiles                                           | —           | read; update settings columns                                                                   |
| templates                                          | read active | read active                                                                                     |
| letters                                            | —           | read (not the 3 secret columns); create drafts; update studio columns and `archived_at`; delete |
| letter_chapters                                    | —           | read, create, update, delete (through the parent letter)                                        |
| letter_media                                       | —           | read; update caption, transcript, order; delete                                                 |
| letter_views/events/reactions                      | —           | read                                                                                            |
| subscriptions, letter_credits                      | —           | read                                                                                            |
| letter_lock_answers, rate_limit_buckets, email_log | —           | —                                                                                               |

What this means in practice:

- A user never reads or changes another user's rows. Another user's letter is
  simply invisible.
- A user can never read `password_hash`, `public_token_hash` or
  `token_ciphertext`, even on their own letters.
- A user cannot publish, revoke, lock, change the owner or set the link
  directly. Those columns are not granted; the server does it with the service
  role after its own checks (Phases 4–6).
- Media rows are created only by the server after it has checked the uploaded
  file.
- Recipients have no database access at all. The server finds a letter by the
  hash of its link token and returns only what the recipient may see (Phase 5).
- `rate_limit_hit()` is the only function, and only the service role can call it.

### Phase 6 additions (migration `20261219100000_dashboard.sql`)

- `profiles.notify_before_reveal` (the owner may change it) and
  `letters.reminder_sent_at` (server only) for the evening-before reminder.
- The `stage_time` event type.
- Indexes for the dashboard lists (drafts by last change, opened letters,
  reminders due).
- **Two-step sign-in in the database:** `private.mfa_satisfied()` and a
  restrictive policy "mfa: <table>" on profiles, letters, letter_chapters,
  letter_media, letter_surprises, letter_views, letter_events,
  letter_reactions, subscriptions, letter_credits and the media bucket. A
  restrictive policy is ANDed with the ordinary ones, so it can only take
  access away: an account with a verified authenticator factor needs an
  `aal2` session.

### Phase 7 addition (migration `20261220100000_retired_links.sql`)

- `retired_links` and the `letters_retire_link` trigger
  (`private.retire_letter_link()`), described above.

### telegram_logins

Pending "Telegram orqali kirish" requests, 15 minutes each: `browser_hash`
(SHA-256 of the secret in the browser's httpOnly cookie), `start_token` (in
the t.me link, unique), `phone_hash` (HMAC of the number, never the number),
`intent` (`signIn` | `link`, with `user_id` only for `link`), `next_path`,
`locale`, `telegram_id` and `display_name` (once the bot sees the person),
`code_hash` and `code_expires_at` (the bot's code, 5 minutes), `codes_sent`
(at most 3), `attempts` (at most 5), `used_at`, `expires_at`. Server only: RLS
on, no policies, no grants to `anon` or `authenticated`. The daily
housekeeping job deletes expired rows.

### Telegram (migration `20261223100000_telegram.sql`)

- `telegram_accounts`, `profiles.notify_channel`, `email_log.channel`,
  described above.

### Telegram sign-in by phone (migration `20261224100000_telegram_phone_login.sql`)

- `telegram_logins`, described above.

### Admin panel (migration `20261225100000_admin.sql`)

- `letters.closed_by_admin_at`: Maktora closed the letter's link. The
  constraint `letters_closed_by_admin_has_no_link` keeps such a letter from
  being published again until the mark is cleared. Owners can neither read nor
  write the column.
- `admin_actions`: what was done from the panel (action, ids, time). The
  service role may only insert and select, so entries are never changed or
  deleted. The targets have no foreign keys: a record outlives its account.
- `admin_overview`, `admin_accounts`, `admin_letters`: the panel's reads,
  executable by the service role only. They return no titles, words,
  recipients, questions, files or replies.

## Storage

One **private** bucket, `letter-media`, limit 100 MB per file, accepting only
JPEG, PNG, WebP, MP3, M4A/AAC, WebM, Ogg, MP4 and QuickTime.

- Objects live at `<owner_id>/<letter_id>/<file>`.
- A signed-in user may read and delete objects only in their own folder.
- There is no upload policy: uploads use one-time signed upload URLs issued by
  the server after it checks ownership and plan limits.
- Recipients receive short-lived signed URLs from the server, never the bucket.

## Types

`src/types/database.generated.ts` is generated from the dev project by
`pnpm db:types`. `src/types/database.ts` derives the row and enum aliases used
by the app. A test compares the generated column lists with the real schema.
