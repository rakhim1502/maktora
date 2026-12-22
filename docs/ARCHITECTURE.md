# Architecture

Maktora is one Next.js (App Router) application on Vercel, backed by a Supabase
Cloud project (Postgres, Auth, Storage). There is no separate API server: pages
render on the server, and mutations are Server Actions or Route Handlers.

```
Browser ──▶ Vercel: Next.js
              ├─ proxy.ts           session refresh · language routing · protected-page shortcut
              ├─ Server Components  read with the user's session (RLS applies)
              ├─ Server Actions     validate (Zod) → rate-limit → Supabase
              └─ Route Handlers     /api/auth/confirm · /api/auth/email-hook · (uploads, cron)
                       │
                       ├──▶ Supabase Auth      accounts, sessions, email links
                       ├──▶ Postgres           RLS + column grants on every table
                       ├──▶ Storage            private bucket, signed URLs
                       └──▶ Resend             account and letter emails
```

## Two ways the server talks to the database

| Client                       | Key            | Used for                                                                                       |
| ---------------------------- | -------------- | ---------------------------------------------------------------------------------------------- |
| `createSupabaseServerClient` | anon + session | Everything a signed-in user does. RLS decides what they see and change                         |
| `createSupabaseAdminClient`  | service role   | Server-only work no user may do directly: publishing, recipient access, rate limits, email log |

The admin client is confined by a lint rule to `src/features/**/server/**` and
`src/app/api/**`. Code using it must perform its own checks first. Recipients
never get a database session: their requests are answered by server code that
looks the letter up by the hash of its link token.

## Source layout

```
src/
  app/[locale]/
    (marketing)/   home, templates, how it works, pricing, FAQ, privacy, terms
    (auth)/        login (+ /login/verify, the second step), register, forgot-password, reset-password
    (dashboard)/   dashboard (D1 archive), letters (D2–D5 tabs, D6 /letters/[id], analytics), settings (D7 account, D8 privacy)
    (studio)/      /create (S01), /create/[letterId]/[step] (S01–S09), …/sent (S10)
    dev/           development-only galleries, the demo studio (/dev/studio), recipient states (/dev/letter/[state]) and the desk fixture (/dev/dashboard/[view])
    letter/        /letter/[token], Phase 5
  app/api/auth/    confirm (email links, OAuth), email-hook (Supabase → Resend)
  app/api/cron/    deliver (scheduled recipient emails, "your letter is open", evening-before reminder), housekeeping (retention)
  app/api/account/ export (the user's data as one JSON file)
  proxy.ts         Next.js proxy (formerly middleware)

  components/      presentation only: envelope, ui, layout, navigation, brand,
                   marketing, auth, dashboard, studio (steps, editor, media,
                   live preview, sent page)
  features/<f>/    domain logic; server-only code in features/<f>/server/
    auth/          schemas, routes, Server Actions, email hook, two-step sign-in
    billing/       entitlements (pure) + loader
    letters/       the letter model, steps, document, theme, schedule, locks,
                   readiness, sharing; server: draft, lock and publish actions,
                   delivery
    media/         upload rules (types, sizes, byte sniffing); server: uploads
    notifications/ send-email (provider + log)
    dashboard/     list model, states, activity summary (pure), the desk fixture; server: queries (RLS) and actions
    profiles/      profile queries, settings model; server: settings, email change, account deletion
    security/      rate limiting
    templates/     catalogue, wax, favourites
    faq/           search
    admin/         the owner's panel: model, fixture; server: who may enter, reads, actions
  lib/
    env.ts         every environment variable, validated
    supabase/      browser, server, admin clients; session refresh
    auth/          getCurrentUser, requireUser
    security/      tokens, hashing, redirects, webhook signatures
    email/         providers (Resend, dev), layout, account emails
    notifications/ channel-neutral provider types
    seo/, utils/
  config/          routes, plans
  i18n/            routing, request config, messages/uz.json, messages/en.json
  types/           database types (generated + derived)
supabase/migrations/   schema, access control, storage, seed
tests/unit · tests/integration · tests/e2e
```

The rule of thumb: **components** render, **features** decide, **lib** holds
infrastructure with no product knowledge.

## Main flows

**Registration.** Form (React Hook Form + Zod) → `registerAction`: validate,
rate-limit, `auth.signUp` with name, language and time zone. A database trigger
creates the profile and the free first-letter credit. Supabase sends the
verification email, or calls the email hook so Maktora sends it in the right
language. The link lands on `/api/auth/confirm`, which verifies it, sets the
session and continues to the dashboard.

**Signed-in pages.** The proxy refreshes the session cookie. The dashboard
layout calls `requireUser()`, loads the profile and entitlements, and renders
the sidebar. Every query runs with the user's session, so RLS returns only
their rows.

**Writing a letter (Phase 4).** `/create` shows the occasions (S01) without
saving anything; the sender's first choice creates the draft and its first
page, and the studio moves to `/create/<id>/occasion`. The studio's layout is
mounted once for all nine steps, so moving between steps never reloads the
draft.

- **State and autosave.** `StudioProvider` holds the draft. Every change is
  saved 800 ms after the last keystroke, as one patch of the changed fields,
  through `saveDraftAction`. Each save carries the version it started from: if
  the letter changed elsewhere, nothing is written and the studio offers to
  reload. Unsaved changes are also kept in `localStorage` and restored after a
  refresh or a failed save, so words are never lost. Failed saves are retried;
  the header shows the state ("Saqlandi", "Saqlanmoqda…", "Saqlab bo‘lmadi").
- **Persistence is an interface** (`StudioPersistence`). The real studio uses
  Server Actions; the S01 page before the first choice and the development
  demo (`/dev/studio`) use an in-browser implementation, clearly labelled, that
  never reaches a server.
- **Writing.** Pages are edited with Tiptap, limited to paragraphs, bold,
  italic, pauses and photos; the editor's output is re-validated on the server
  (`letterDocSchema`) and stored as JSON, never as HTML.
- **Media.** The browser prepares the file (photos re-encoded, durations
  read), asks `requestUploadAction` for a signed upload URL, uploads it with
  progress, then calls `completeUploadAction`, which checks the stored bytes.
- **Locks** are saved by `saveLockAction`, which hashes secrets with Argon2id
  and writes them with the service role after checking ownership as the user.
- **Sealing.** `publishLetterAction` re-loads the draft, runs the same
  readiness checks the review step shows, takes a letter credit when billing
  is active (given back if sealing fails), creates the link token, stores its
  hash and encrypted copy, and sends the emails it promised: the recipient's
  link now (or at the reveal time, through the scheduled job) and the sender's
  confirmation. The sent page (S10) decrypts the link for its owner and shows
  copy, share, QR and print.

**Opening a letter (Phase 5).** `/letter/[token]` is rendered on every request.
`loadRecipientView` (features/recipient/server/load.ts) checks the token's
shape, finds the letter by the token's hash with the service role, reads the
unlock cookie, and asks `decideAccess` (pure, unit-tested) what the link may
show: not found, revoked, expired, not yet (cover and countdown only), locked
(cover and question only) or open. Only an open letter's pages, media list and
due surprise are loaded and sent. A database failure shows "can't be opened
right now", never an error page.

- **The ceremony** (components/recipient) is one client component per screen,
  C1–C10, run by `Ceremony`: it works out the screens this letter has
  (`stagesFor`: photos, voice and surprise only when present), cross-fades
  between them with Motion, and keeps the screen that is fading out inert.
  Simple entrances are CSS keyframes ported from the design. With reduced
  motion the moves become cuts and the seal breaks with one tap; every screen
  offers a way past its animation ("Marosimsiz o‘qish").
- **Services are an interface** (`CeremonyServices`): on the live page they
  call the recipient Server Actions (`openLetterAction` once the words are
  first shown, `recordEventAction`, `sendReactionAction`,
  `recipientMediaAction`); in the studio's preview (S08) and the sample letter
  they record and send nothing. So the sender previews exactly the screens the
  recipient will see, drawn at real device size and scaled into the frame.
- **After unlocking** the page asks the server again; the letter arrives and
  the ceremony continues from the envelope.
- `/letter/sample` is the design's sample letter, built from the translations
  and labelled as a sample. `/dev/letter/[state]` shows every state without a
  database for the browser tests (dev routes only).

**The desk (Phase 6).** Every page below `(dashboard)` calls `requireUser`
and reads through the RLS server client only (features/dashboard/server/
queries.ts): counts per tab, one page of 20 letters per tab with search,
the archive overview, one letter's detail and activity. The letter's state
(draft, scheduled, delivered, opened, revoked, expired) is worked out from its
dates by `letterState`; D6's numbers and timeline come from the raw views,
events and replies through `summarizeActivity` (both pure, unit-tested).

- **Actions are an interface** (`DashboardServices`, `SettingsServices`): the
  live pages call Server Actions and refresh; `/dev/dashboard/[view]` uses an
  in-memory stand-in over made-up letters, so every screen and action runs in
  the browser tests without a database.
- **Server powers after ownership.** Each action loads the letter as the user
  first (another user's letter is "not found"), then uses the service role
  only for what needs it (the link's secrets, storage), filtered by owner.
- **Two-step sign-in** redirects after the password to `/login/verify`; the
  database itself refuses a one-step session for such an account (see
  SECURITY.md).

## Languages

next-intl. Uzbek is the default at `/`, English lives at `/en`. Every string,
including validation errors and emails, comes from `src/i18n/messages/`. Tests
check that both catalogues have the same keys and placeholders, and check
Uzbek spelling of oʻ/gʻ and the tutuq belgisi. An account's language is stored
on its profile and used for its emails.

### Messages sent to the browser

The server renders with every message, but client components only receive the
groups their route needs (`src/i18n/client-messages.tsx`): a shared set in the
root layout, then one group per route layout (marketing, auth, studio, letter,
desk). Nested providers replace rather than merge, so each group repeats the
shared namespaces. This cut the sample letter's HTML from 112 KB to 41 KB. The
browser tests fail on any missing-message error, so a component that needs a
namespace outside its group is caught.

### Security headers

`src/proxy.ts` sets a per-request Content-Security-Policy, with a nonce on the
pages that are rendered on demand (see SECURITY.md). The desk layout is forced
dynamic for the same reason.

## Plans and entitlements

`src/config/plans.ts` defines the plans from the design (free first letter,
single letter, Maktubdosh, Atelier) and their limits. Prices are blank until
set.

`resolveEntitlements()` is a pure function: given an account's subscriptions and
letter credits, it returns the plan whose limits apply and whether the account
can publish. The studio and the server both use it. A future payment provider
only has to write `subscriptions` and `letter_credits` rows, verified through
its webhook; nothing else changes.

Until billing exists, `PRE_BILLING_ACCESS = 'maktubdosh'` gives every account
Maktubdosh limits and does not count letters. Setting it to `null` switches to
real entitlements.

## Notifications

`src/lib/notifications/types.ts` defines a channel-neutral provider
(`send(message) → sent | not_sent | failed`). Email uses Resend, or a
development fallback that prints the message and reports `not_sent`. SMS
(Eskiz) can be added later as another provider for the `sms` channel without
changing callers. Every send is logged with a hashed address.

Notifications to a sender go through `notifyOwner`
(`src/features/notifications/server/notify-owner.ts`): it tries the channel the
sender chose (`profiles.notify_channel`), then the other one, and never writes
to a Telegram account's placeholder address. The Telegram channel is the
Maktora bot (`src/lib/telegram/bot.ts`); the same message parts feed the email
and the bot (`letterMessageParts`).

Telegram sign-in (phone number → the bot confirms it and sends a code → the
code on the site): `src/features/auth/telegram-login.ts` (phone, code, cookie
and webhook-secret helpers), `src/features/auth/server/telegram-actions.ts`
(the two steps on the site), `src/features/auth/server/telegram-bot.ts` and
`src/app/api/telegram/webhook/route.ts` (what the bot does with a message),
`src/features/auth/server/telegram.ts` (find or create the account, open the
session), `src/components/auth/telegram-phone-flow.tsx` (the screens, on
`/login/telegram` and in Settings → Account). See SECURITY.md.

The Mini App: `/tg` (`src/app/[locale]/tg`, `src/components/auth/mini-app-launcher.tsx`)
reads Telegram's launch data and signs in through `signInWithMiniAppAction`
(`src/lib/telegram/mini-app.ts` checks the signature). `src/instrumentation.ts`
sets up the bot when a server starts (webhook, menu button):
`src/features/auth/server/telegram-startup.ts`.

## Admin panel

`/admin` (`src/app/[locale]/(admin)`, `src/components/admin`,
`src/features/admin`). `server/access.ts` decides who may enter and is called by
the layout, every page, every read and every action. Reads go through three
database functions that return only counts, dates and states; actions write to
`admin_actions` before they change anything. The screens take their actions
from `AdminServices`: Server Actions in the app, memory in `/dev/admin`.
A page whose database lacks the migration says so instead of failing.

## Testing

| Layer       | Tool             | What it covers                                                                                                                                                                |
| ----------- | ---------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Unit        | Vitest           | Validation, tokens, hashing, redirects, webhooks, emails, entitlements, i18n                                                                                                  |
| Integration | Vitest + PGlite  | Every migration and RLS rule on a real Postgres in memory; auth Server Actions                                                                                                |
| End to end  | Playwright + axe | Every page at 375, 390, 768, 1024, 1440 px: layout, accessibility, languages, CSP, missing messages; the studio, the recipient's ceremony and the desk through their fixtures |
| Live        | Playwright       | `pnpm test:live`: one phone run of the whole journey against the dev Supabase project, with a throwaway account that it deletes                                               |

PGlite runs Postgres inside the test process, which is how the database rules
are tested without Docker or a local Supabase.
