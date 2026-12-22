# Maktora

> Ba’zi narsalar shunchalik qadrliki, oddiy xabarga sig‘maydi.
> _Some feelings deserve more than a message._

Maktora is a digital stationery service. A sender writes a personal letter, adds
photographs, a voice note and hidden surprises, seals it with wax and sends a
private link. The recipient opens a sealed envelope, breaks the seal and reads the
letter. Recipients never need an account.

The visual source of truth is the approved design canvas, mirrored read-only in
[`design-reference/`](design-reference/). The full audit and plan are in
[`docs/PHASE-0-AUDIT.md`](docs/PHASE-0-AUDIT.md), progress is tracked in
[`docs/PROGRESS.md`](docs/PROGRESS.md), and going live is described in
[`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md).

## Stack

| Layer      | Choice                                                                            |
| ---------- | --------------------------------------------------------------------------------- |
| App        | Next.js 16 (App Router, Turbopack, `src/proxy.ts`), React 19, TypeScript (strict) |
| Styling    | Tailwind CSS v4 with design tokens in `src/app/globals.css` (no default palette)  |
| i18n       | next-intl, Uzbek (`uz`, default, unprefixed URLs) and English (`/en/…`)           |
| Data       | Supabase Cloud (Postgres, Auth, Storage, Row Level Security)                      |
| Validation | Zod                                                                               |
| Tests      | Vitest + Testing Library (unit/integration), Playwright + axe (E2E)               |
| Hosting    | Vercel and Supabase Cloud                                                         |

Docker is **not** required at any point.

## Local setup

Requirements: Node 22 or newer, and pnpm 11 (run `corepack enable` and the
version in `package.json` is used).

```bash
pnpm install
cp .env.example .env.local      # then fill in the values, see below
pnpm dev                        # http://localhost:3000
```

The marketing pages render without Supabase. Features that need the database
(sign-in, studio, dashboard, recipient links) report a clear configuration error
until `.env.local` holds the credentials of your **development** Supabase project.

## Supabase Cloud setup

Maktora uses two completely separate Supabase Cloud projects:

| Project        | Used by                      | Credentials live in               |
| -------------- | ---------------------------- | --------------------------------- |
| `maktora-dev`  | local development, E2E tests | `.env.local` (never committed)    |
| `maktora-prod` | the live site                | Vercel environment variables only |

Never put production keys in `.env.local`, and never point a development
machine at the production database.

### 1. Create the development project

1. Sign in at [supabase.com](https://supabase.com/dashboard) and choose **New project**.
2. Name it `maktora-dev`. Pick the region closest to your users (for Uzbekistan,
   Frankfurt `eu-central-1` is a good choice). Generate a strong database password
   and keep it in your password manager.
3. When the project is ready, open **Project Settings → API** and copy these
   into `.env.local`:
   - **Project URL** → `NEXT_PUBLIC_SUPABASE_URL`
   - **anon / publishable key** → `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - **service_role / secret key** → `SUPABASE_SERVICE_ROLE_KEY` (server only)
4. Also set `SUPABASE_PROJECT_REF` (the subdomain of the project URL) and
   `SUPABASE_DB_PASSWORD`.
5. Check the connection:

   ```bash
   pnpm check:supabase
   ```

   This confirms that the project answers and that both keys are accepted.
   After step 3 it also confirms that the migrations are applied, that
   anonymous visitors cannot read letters and that the media bucket is
   private. It never prints a key.

### 2. Configure Auth

In **Authentication → URL Configuration** of the dev project:

- **Site URL:** `http://localhost:3000`
- **Redirect URLs:** `http://localhost:3000/**`

Every link in an account email (verify, sign-in link, password reset, email
change) lands on `/api/auth/confirm`, which checks it and then continues to a
page on this site only.

In **Authentication → Providers → Email** (or **Sign In / Providers**):

- keep **Confirm email** on: an account is usable only once its address is verified;
- set **Minimum password length** to `10`, matching the app's own rule;
- turn on **leaked password protection** if your plan offers it.

**Account emails.** There are two ways to send them:

1. **Supabase's built-in mailer** (simplest for development). It sends only a
   few messages an hour and in English only. So that links also work when
   opened on another device, change these templates in **Authentication →
   Email Templates**:

   | Template       | Link                                                                                             |
   | -------------- | ------------------------------------------------------------------------------------------------ |
   | Confirm signup | `{{ .SiteURL }}/api/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/dashboard`         |
   | Magic link     | `{{ .SiteURL }}/api/auth/confirm?token_hash={{ .TokenHash }}&type=email&next=/dashboard`         |
   | Reset password | `{{ .SiteURL }}/api/auth/confirm?token_hash={{ .TokenHash }}&type=recovery&next=/reset-password` |

2. **Maktora's own emails** (production). Bilingual, in the Maktora design, sent
   through Resend. Set `RESEND_API_KEY` and `EMAIL_FROM`, then in
   **Authentication → Hooks** add a **Send Email** hook of type HTTPS with the
   URL `<NEXT_PUBLIC_APP_URL>/api/auth/email-hook`. Generate its secret there
   and paste it, unchanged, into `SEND_EMAIL_HOOK_SECRET`. Supabase must be able
   to reach the URL, so in development this needs a public tunnel; most
   developers keep option 1 locally.

   The hook refuses any request whose signature does not match. In
   production, if Resend is not configured, it answers with an error, so
   Supabase reports that the email could not be sent. It never claims it was.

**Google and Apple sign-in** are hidden until you enable a provider in
**Authentication → Providers** and set `AUTH_GOOGLE_ENABLED=true` or
`AUTH_APPLE_ENABLED=true`.

**Telegram sign-in** appears once `TELEGRAM_BOT_TOKEN` and
`TELEGRAM_BOT_USERNAME` are set: the person types their phone number, the
Maktora bot confirms it and sends a code, and the code signs them in. The bot
also sends their notifications, and opens Maktora inside Telegram as a Mini
App (`/tg`), signed in from Telegram's launch data. Telegram delivers the bot's messages only to an
https address, so it can be tried on the test site, not on localhost. Setup:
docs/DEPLOYMENT.md, "Telegram".

### 3. Apply migrations

The schema, RLS policies, storage buckets and storage policies are SQL files in
[`supabase/migrations/`](supabase/migrations/). They are applied to the cloud
project with `pnpm db:push`, so no Docker is needed:

```bash
# once per machine: log in and link this folder to the DEV project
pnpm dlx supabase login
pnpm dlx supabase link --project-ref <dev-project-ref>

# see what would be applied, then apply new migrations to the DEV project
pnpm db:push --dry-run
pnpm db:push

# check that they landed
pnpm check:supabase

# regenerate TypeScript types after a schema change (uses SUPABASE_PROJECT_REF)
pnpm db:types
```

Use `pnpm db:push` rather than `supabase db push`. Without `--remote` the
Supabase CLI targets a local Docker database, which Maktora does not use. With
`--remote` it connects to `db.<ref>.supabase.co`, which has only an IPv6 address
and times out on networks without IPv6. `pnpm db:push` connects through the
project's connection pooler (IPv4) instead. It reads `SUPABASE_PROJECT_REF` and
`SUPABASE_DB_PASSWORD` from `.env.local` and takes the pooler address saved by
`supabase link`, or from `SUPABASE_POOLER_HOST`. It refuses to run if the folder
is linked to a different project than `SUPABASE_PROJECT_REF`, and never prints
the password.

The migrations create the tables and their access rules (RLS and per-column
grants), the private `letter-media` bucket and its policies, and the eight
templates. `pnpm db:types` writes `src/types/database.generated.ts`; never
edit that file by hand.

`pnpm test` applies every migration to an in-memory Postgres (PGlite) and
checks the access rules, such as "user A cannot read or change user B's
letters". So a broken policy fails the tests before it reaches any project,
without Docker.

To create a new migration, run `pnpm dlx supabase migration new <name>`, write
the SQL, push it to dev, and commit the file. Migrations are never edited after
they have been pushed to production.

### 4. Production

The same migrations go to the production project, only from a trusted machine
or CI. Variables already set in the environment take precedence over
`.env.local`, so production values are passed explicitly and never written to
`.env.local`:

```bash
pnpm dlx supabase link --project-ref <prod-project-ref>
SUPABASE_PROJECT_REF=<prod-project-ref> \
SUPABASE_DB_PASSWORD=<prod-db-password> \
SUPABASE_POOLER_HOST=<prod-pooler-host>:5432 \
  pnpm db:push --dry-run        # then again without --dry-run
pnpm dlx supabase link --project-ref <dev-project-ref>   # switch back afterwards
```

The pooler host is shown in the dashboard under Connect → Session pooler.

Production Auth uses your real domain for the Site URL and redirect URLs. The
whole production setup (Supabase, Resend, Vercel variables, domain, scheduled
jobs) and the launch checklist are in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

## Environment variables

Every variable is documented in [`.env.example`](.env.example). In short:

| Variable                                       | Scope      | Purpose                                                                                                        |
| ---------------------------------------------- | ---------- | -------------------------------------------------------------------------------------------------------------- |
| `NEXT_PUBLIC_APP_URL`                          | public     | Base URL for links, QR codes and emails                                                                        |
| `NEXT_PUBLIC_SUPABASE_URL`                     | public     | Supabase project URL                                                                                           |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY`                | public     | Client key. Safe only because of RLS                                                                           |
| `SUPABASE_SERVICE_ROLE_KEY`                    | **server** | Bypasses RLS. Server code only, guarded at runtime and by lint                                                 |
| `SUPABASE_PROJECT_REF`, `SUPABASE_DB_PASSWORD` | CLI        | Migrations (`pnpm db:push`) and types (`pnpm db:types`)                                                        |
| `SUPABASE_POOLER_HOST`                         | CLI        | Optional. Session pooler host; by default taken from `supabase link`                                           |
| `TOKEN_ENCRYPTION_KEY`                         | **server** | Encrypts stored share tokens. **Required to seal letters**; generate with `openssl rand -base64 32`            |
| `UNLOCK_COOKIE_SECRET`                         | **server** | Signs the "letter unlocked" cookie. **Required to open locked letters**; at least 32 characters                |
| `SEND_EMAIL_HOOK_SECRET`                       | **server** | Verifies Supabase's Send Email hook. Empty means the hook is off                                               |
| `AUTH_GOOGLE_ENABLED`, `AUTH_APPLE_ENABLED`    | server     | Show the Google or Apple sign-in buttons. Only after configuring the provider                                  |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`  | **server** | The Maktora bot: Telegram sign-in (phone number + code) and notifications. Both or neither                     |
| `CRON_SECRET`                                  | **server** | Authenticates `/api/cron/*`. Empty means every call is refused                                                 |
| `RESEND_API_KEY`, `EMAIL_FROM`                 | **server** | Email. If missing, nothing is sent and the app says so                                                         |
| `ADMIN_ACCOUNTS`                               | **server** | Who may open the admin panel (`/admin`): account emails or ids, comma separated. Empty means there is no panel |
| `MAKTORA_TEST_SITE`                            | server     | `true` only on a test site: no indexing, email optional. Never on the real launch                              |
| `ENABLE_DEV_ROUTES`                            | server     | Enables `/dev/*` (component gallery, demo studio) in a production build. Never in real production              |
| `CONTACT_EMAIL`                                | server     | Atelier inbox. If empty, every contact action is hidden. Read at build time: redeploy after changing it        |

The service-role key can only be imported inside `src/features/**/server/**` and
`src/app/api/**` (an ESLint rule). It also throws if it is ever read in a browser.

## Commands

| Command                     | What it does                                                           |
| --------------------------- | ---------------------------------------------------------------------- |
| `pnpm dev`                  | Development server                                                     |
| `pnpm build` / `pnpm start` | Production build and server                                            |
| `pnpm typecheck`            | TypeScript, no emit                                                    |
| `pnpm lint`                 | ESLint                                                                 |
| `pnpm test`                 | Unit and integration tests (Vitest)                                    |
| `pnpm test:e2e`             | Playwright at 375, 390, 768, 1024 and 1440 px. Builds the app first    |
| `pnpm test:live`            | The whole journey once against the dev Supabase project (see below)    |
| `pnpm check`                | typecheck, lint and unit tests                                         |
| `pnpm check:supabase`       | Verifies the Supabase credentials, migrations and access rules         |
| `pnpm check:deploy`         | Checks the production settings (enforced in Vercel's production build) |
| `pnpm db:push`              | Applies new migrations to the dev project (`--dry-run` to preview)     |
| `pnpm db:types`             | Regenerates database types from the dev project                        |
| `pnpm brand:check`          | Fails if any old placeholder brand name remains                        |

In development:

- `/dev/components` is the design-system gallery.
- `/dev/studio/occasion` is a demo of the whole letter studio (S01–S10) that
  runs entirely in the browser. It is marked as a development fixture, saves
  nothing to a server and sends nothing, so the studio can be tried before a
  Supabase project exists.

### The live check (`pnpm test:live`)

`pnpm test:e2e` runs without Supabase, through in-memory fixtures. `pnpm
test:live` is the one run that uses the real dev project from `.env.local`, on a
390 px phone, with throwaway confirmed accounts (`maktora-live-…@example.com`):

- `live-flow.spec.ts`: write a letter with a photo, seal it, open the link as
  the recipient, see the opening on the desk, revoke the link, and delete the
  account through Settings, checking that the account and its files are gone;
- `live-extras.spec.ts`: a voice note and a film, a question lock, the full
  ceremony with the wax seal, a written reply, a scheduled letter, and two-step
  sign-in with a real authenticator code.

Every account it creates is deleted, also when a step fails.

It refuses to run if `SUPABASE_PROJECT_REF` does not match
`NEXT_PUBLIC_SUPABASE_URL`, so it cannot be pointed at production by a mixed-up
file. Never run it with production credentials. It builds the app on port 3300,
so stop any other `next start` that shares `.next` first.

### Scheduled jobs

Both are called with `Authorization: Bearer <CRON_SECRET>`; without a secret
every call is refused.

- `/api/cron/deliver` emails recipients whose scheduled
  letter has opened (when the sender chose email delivery), retries failed
  sends up to 5 times, tells senders their scheduled letter is open, and sends
  the "it opens tomorrow" reminder at 19:00 the evening before, in the letter's
  time zone, to senders who turned it on.
- `/api/cron/housekeeping` (daily) deletes opened letters past the period the
  sender chose in Settings → Privacy ("one year" or "30 days" after the first
  opening), with their files. "Never" keeps them.

Opening a letter never depends on these jobs: the letter page checks the
reveal time itself. The schedules are in `vercel.json`: daily on any plan
(deliver at 19:00 Tashkent, housekeeping at 03:30). On Vercel Pro, change
deliver to every 5 minutes so "your letter has opened" emails arrive within
minutes; see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md#8-scheduled-jobs).

### Two-step sign-in

Settings → Privacy can turn on two-step sign-in with an authenticator app
(TOTP). Enable **Authentication → Multi-Factor → TOTP** in each Supabase
project (it is on by default in new projects).

### Admin panel

`/admin` (`/en/admin`) is for the site's owner: numbers, accounts, letters as
dates and states, and a log of every change. It never shows a letter's title,
words or recipient. To open it:

1. put your account's email in `ADMIN_ACCOUNTS` (`.env.local`, and Vercel);
2. apply the migration `20261225100000_admin.sql` (`pnpm db:push`);
3. turn on two-step sign-in in Settings → Privacy.

Everyone else gets "page not found". `/dev/admin/overview` shows the panel over
made-up data. Details: [docs/SECURITY.md](docs/SECURITY.md#admin-panel).

## Project structure

```
src/
  app/[locale]/        routes (marketing, auth, dashboard, studio, letter)
  components/          envelope, ui, layout, navigation, brand, marketing …
  features/            domain logic per feature (server code in */server)
  i18n/                routing, request config, uz.json / en.json catalogues
  lib/                 env validation, Supabase clients, security, email, utils
  config/              route map, plans
  types/               database types
supabase/migrations/   SQL migrations (schema, RLS, storage, templates)
tests/                 unit, integration, e2e
design-reference/      the approved design, read-only
docs/                  audit, architecture, database, security, deployment, progress
```
