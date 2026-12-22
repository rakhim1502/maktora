# Deploying Maktora

This guide takes Maktora from this repository to a live site: the app on
Vercel, the data on a **production** Supabase Cloud project, email through
Resend, on your own domain. Work through the steps in order. The checklist at
the end is how you know it is ready.

Development and production never share anything: separate Supabase projects,
separate keys, separate secrets. Production keys live only in Vercel and in your
password manager, never in `.env.local`.

## What runs where

| Part                       | Where                           | Notes                                                 |
| -------------------------- | ------------------------------- | ----------------------------------------------------- |
| Web app, API, server code  | Vercel (region `fra1`)          | Set in `vercel.json`. Put it near the Supabase region |
| Database, sign-in, storage | Supabase project `maktora-prod` | Migrations from `supabase/migrations/`                |
| Emails                     | Resend                          | Account emails through the Supabase Send Email hook   |
| Scheduled jobs             | Vercel Cron                     | `/api/cron/deliver` and `/api/cron/housekeeping`      |

## Before you start

You need:

- a **GitHub** (or GitLab/Bitbucket) repository with this code pushed to it.
  The folder is not a git repository with commits yet; commit and push it first;
- a **Vercel** account;
- a **Supabase** account, for the new `maktora-prod` project;
- a **domain** you control, for example `maktora.uz`;
- a **Resend** account, with the right to add DNS records on that domain.

Two choices to make first:

1. **Vercel plan.** On Hobby (free), a scheduled job can run at most once a
   day, so "your letter has opened" emails go out once a day. On Pro, they can
   go every 5 minutes. Hobby is also for non-commercial use only, so a paid
   product belongs on Pro. See step 8.
2. **Supabase plan.** Free projects are paused after a week without activity
   and have no daily backups. Use Pro for production.

## 1. Create the production Supabase project

1. In the Supabase dashboard choose **New project**. Name it `maktora-prod`.
2. Region: **Frankfurt (`eu-central-1`)**, the closest to Uzbekistan. Vercel's
   matching region is `fra1`, already set in `vercel.json`. If you choose
   another region, change `regions` in `vercel.json` to the Vercel region
   nearest to it.
3. Generate a strong database password and store it in your password manager.
4. From **Project Settings → API**, keep these for step 6 (password manager,
   not a file in this folder):
   - Project URL
   - anon / publishable key
   - service_role / secret key
5. From **Connect → Session pooler**, note the pooler host, for example
   `aws-1-eu-central-1.pooler.supabase.com`.

## 2. Apply the migrations

From a trusted machine, in a fresh terminal. The production values are given
for this one command only, so they are never written to `.env.local`:

```bash
pnpm dlx supabase link --project-ref <prod-ref>

SUPABASE_PROJECT_REF=<prod-ref> \
SUPABASE_DB_PASSWORD='<prod-db-password>' \
SUPABASE_POOLER_HOST=<prod-pooler-host>:5432 \
  pnpm db:push --dry-run

# if the list is what you expect (on a new project: every migration):
SUPABASE_PROJECT_REF=<prod-ref> \
SUPABASE_DB_PASSWORD='<prod-db-password>' \
SUPABASE_POOLER_HOST=<prod-pooler-host>:5432 \
  pnpm db:push --yes

# link this folder back to the dev project
pnpm dlx supabase link --project-ref <dev-ref>
```

Then check the project with the same kind of one-off variables:

```bash
SUPABASE_PROJECT_REF=<prod-ref> \
NEXT_PUBLIC_SUPABASE_URL=https://<prod-ref>.supabase.co \
NEXT_PUBLIC_SUPABASE_ANON_KEY='<prod-anon-key>' \
SUPABASE_SERVICE_ROLE_KEY='<prod-service-key>' \
  pnpm check:supabase
```

It must report: both keys accepted, 8 templates public, letters closed to
anonymous visitors, media bucket private. Clear the terminal history afterwards
if your shell keeps one.

The migrations create everything: tables, Row Level Security, per-column
grants, the private `letter-media` bucket with its size and type limits and its
policies, the eight templates, and the retired-links table. Nothing is created
by hand.

**Later migrations.** Always: write the migration, run `pnpm test` (it applies
every migration to an in-memory Postgres and checks the access rules), push it
to dev, try it there, and only then push it to production the same way.
Migrations already pushed to production are never edited.

## 3. Configure Supabase Auth (production project)

**Authentication → URL Configuration**

- **Site URL:** `https://<your-domain>`
- **Redirect URLs:** `https://<your-domain>/**`

**Authentication → Sign In / Providers → Email**

- **Confirm email:** on.
- **Minimum password length:** `10` (the app's own rule).
- **Leaked password protection:** on (Pro).

**Authentication → Multi-Factor:** enable **TOTP** (Settings → Privacy →
two-step sign-in uses it).

**Authentication → Hooks → Send Email hook** (after the domain works, step 7):

- Type **HTTPS**, URL `https://<your-domain>/api/auth/email-hook`.
- Generate the secret there and put it, unchanged, in Vercel as
  `SEND_EMAIL_HOOK_SECRET`.
- With the hook on, every account email (confirm, sign-in link, password
  reset, email change) is sent by Maktora, in the account's language and the
  Maktora design. Supabase's own templates are no longer used.

**Authentication → Rate Limits:** the defaults are fine to start. The app adds
its own limits on top (see SECURITY.md).

**Google / Apple sign-in** stay hidden unless you configure the provider here
and set `AUTH_GOOGLE_ENABLED` / `AUTH_APPLE_ENABLED` to `true` in Vercel.

Finally, open **Advisors → Security Advisor** and confirm it reports no errors.

### Telegram (optional)

"Telegram orqali kirish" and the notifications go through one Maktora bot
**per site address**: a test bot for the `vercel.app` test site and a
production bot for the domain. For each:

1. In Telegram, open **@BotFather**, send `/newbot`, and choose its name and
   username (e.g. `maktora_bot`; for the test site `maktora_test_bot`).
   BotFather replies with the bot's **token**: it is a password, keep it only
   in your password manager and Vercel. Give the bot the Maktora name and
   picture: people see them when they sign in.
2. Add to Vercel (step 6) `TELEGRAM_BOT_TOKEN` and `TELEGRAM_BOT_USERNAME`
   (without `@`), and redeploy.

Nothing else to set up: when a server starts (and before each Telegram
sign-in) the site tells Telegram to send the bot's messages to
`https://<site>/api/telegram/webhook`, with a secret header derived from the
token (any other caller is refused), and sets the bot's menu button to open
the **Maktora Mini App** at `https://<site>/tg`. BotFather's Login Widget and
OpenID Connect settings are not used.

**Mini App.** Inside Telegram, the menu button, the bot's welcome and the
buttons under its notifications open Maktora as a Mini App: Telegram's signed
launch data signs the person in at once (no phone number or code). Optionally,
in @BotFather → the bot → **Bot Settings → Configure Mini App**, set the same
URL (`https://<site>/tg`) to also get the "Open" button on the bot's profile.
In Telegram Web (web.telegram.org) Mini Apps run in a frame, where browsers
block sign-in cookies; there `/tg` explains this and offers to open the site
in the browser. The Telegram apps (phone and desktop) are not affected.

How sign-in works: the person types their phone number on the site and opens
the bot from the link shown. The bot asks them to share their contact, checks
it is their own and that its number matches, and sends a 6-digit code (valid
5 minutes). The code typed on the site, in the same browser, signs them in or
makes their account. The number is compared as a keyed hash and never stored.

Telegram accounts have no email: Supabase holds a placeholder address
(`tg-<id>@telegram.maktora.invalid`) that is never written to. People can add
a real address later in Settings → Account.

## 4. Set up email (Resend)

1. In Resend, **Domains → Add domain**, for example `maktora.uz` (or a
   subdomain such as `mail.maktora.uz`).
2. Add the DNS records Resend shows (SPF and DKIM; add a DMARC record too) and
   wait until the domain is **Verified**.
3. Create an API key with **sending access** only. It goes into Vercel as
   `RESEND_API_KEY`.
4. Choose the sender, for example `Maktora <xat@maktora.uz>`. It goes into
   Vercel as `EMAIL_FROM`.

Without these two, production refuses to deploy (step 6): Maktora never pretends
an email was sent.

## 5. Generate the app's secrets

Three values, each different, each new for production (never the dev ones):

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

Run it three times, for `TOKEN_ENCRYPTION_KEY`, `UNLOCK_COOKIE_SECRET` and
`CRON_SECRET`. Store them in your password manager. What changing one later
does:

| Secret                 | If it changes                                                                                 |
| ---------------------- | --------------------------------------------------------------------------------------------- |
| `TOKEN_ENCRYPTION_KEY` | Links keep working, but senders can no longer copy existing links again (a new link fixes it) |
| `UNLOCK_COOKIE_SECRET` | Recipients who unlocked a letter are asked for its password or answer again                   |
| `CRON_SECRET`          | Nothing visible; Vercel sends the new value to the scheduled jobs                             |

## 6. Create the Vercel project

1. **Add New → Project**, import the repository.
2. Vercel detects Next.js. `vercel.json` already sets the install command
   (`pnpm install --frozen-lockfile`), the build command
   (`pnpm check:deploy && pnpm build`), the region and the scheduled jobs.
3. **Settings → General → Node.js Version:** 22.x or newer.
4. **Settings → Environment Variables**, scope **Production**:

   | Variable                          | Value                                                            |
   | --------------------------------- | ---------------------------------------------------------------- |
   | `NEXT_PUBLIC_APP_URL`             | `https://<your-domain>` (no trailing slash)                      |
   | `NEXT_PUBLIC_SUPABASE_URL`        | the production Project URL                                       |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY`   | the production anon / publishable key                            |
   | `SUPABASE_SERVICE_ROLE_KEY`       | the production service_role key (mark **Sensitive**)             |
   | `TOKEN_ENCRYPTION_KEY`            | from step 5 (Sensitive)                                          |
   | `UNLOCK_COOKIE_SECRET`            | from step 5 (Sensitive)                                          |
   | `CRON_SECRET`                     | from step 5 (Sensitive)                                          |
   | `RESEND_API_KEY`                  | from step 4 (Sensitive)                                          |
   | `EMAIL_FROM`                      | from step 4                                                      |
   | `SEND_EMAIL_HOOK_SECRET`          | from step 3, once the hook exists (Sensitive)                    |
   | `CONTACT_EMAIL`                   | the atelier's inbox                                              |
   | `TELEGRAM_BOT_TOKEN`, `_USERNAME` | optional, from "Telegram" in step 3 (the production bot)         |
   | `ADMIN_ACCOUNTS`                  | your own account's email, to open `/admin` (optional)            |
   | `ENABLE_EXPERIMENTAL_COREPACK`    | `1` (so Vercel installs with the pnpm version in `package.json`) |

   Do **not** set `ENABLE_DEV_ROUTES`, `MAKTORA_TEST_SITE`,
   `SUPABASE_DB_PASSWORD` or `SUPABASE_PROJECT_REF` in Vercel for the real
   launch: the app does not need them.

5. Deploy. The build starts with `pnpm check:deploy`. On a production
   deployment it stops the build if anything above is missing or malformed:
   a non-https address, a weak or repeated secret, a missing email setting,
   a secret under a `NEXT_PUBLIC_` name, or dev routes switched on. It names
   the variables, never their values.

**Preview deployments** (optional). If you use them, give the Preview scope the
**dev** project's keys, never production ones, and its own secrets. Add the
preview address to the dev project's Redirect URLs, and keep Vercel's
Deployment Protection on so previews are not public.

`NEXT_PUBLIC_*` values are built into the pages, so after changing one, redeploy.

## 7. Connect the domain

1. Vercel → **Settings → Domains → Add** `<your-domain>` and `www.<your-domain>`.
   Make the bare domain primary and let `www` redirect to it.
2. At your DNS provider, add the records Vercel shows. HTTPS certificates are
   issued automatically.
3. Check that `NEXT_PUBLIC_APP_URL`, the Supabase **Site URL** and **Redirect
   URLs**, and the **Send Email hook** URL all use exactly this address. Redeploy
   if you changed `NEXT_PUBLIC_APP_URL`.

The site already sends HSTS with `preload`. Submit the domain to
hstspreload.org only once you are sure every subdomain will always be https.

## 8. Scheduled jobs

`vercel.json` declares two jobs. Vercel calls them with
`Authorization: Bearer <CRON_SECRET>` automatically; without the right secret
both refuse every call.

| Job                      | What it does                                                                                                                | Schedule in `vercel.json`      |
| ------------------------ | --------------------------------------------------------------------------------------------------------------------------- | ------------------------------ |
| `/api/cron/deliver`      | Emails recipients whose scheduled letter has opened, retries failed sends, tells senders, sends the evening-before reminder | `0 14 * * *` (19:00 Tashkent)  |
| `/api/cron/housekeeping` | Deletes opened letters past the sender's retention choice, with their files                                                 | `30 22 * * *` (03:30 Tashkent) |

The schedules are in UTC and work on every Vercel plan. On Hobby, Vercel may
run a daily job at any minute within its hour.

**On Pro**, change the deliver schedule to `*/5 * * * *` so "your letter has
opened" emails arrive within minutes. Do not use a frequent schedule on Hobby:
Vercel rejects the deployment.

Opening a letter never depends on these jobs. The letter page checks the
reveal time on every request, so a scheduled letter opens on time even if a job
is late.

To run a job by hand (for example to check it):

```bash
curl -i -H "Authorization: Bearer <CRON_SECRET>" https://<your-domain>/api/cron/deliver
```

It answers with counts only, for example
`{"delivered":0,"failed":0,"notified":0,"reminded":0}`.

## 9. Production checklist

Tick every line before announcing the site.

**Settings**

- [ ] The production build passed `pnpm check:deploy` with no warnings you did
      not expect.
- [ ] `pnpm check:supabase` against production: all checks pass (step 2).
- [ ] Supabase Security Advisor: no errors.
- [ ] Supabase Auth Site URL, Redirect URLs and email hook URL use the real
      domain. TOTP is enabled.
- [ ] Resend domain verified; SPF, DKIM and DMARC records in place.

**The site**

- [ ] `https://<your-domain>` loads in Uzbek, `/en` in English;
      `http://` and `www.` redirect to it.
- [ ] Response headers include `Content-Security-Policy`,
      `Strict-Transport-Security`, `X-Frame-Options: DENY`
      (`curl -I https://<your-domain>`).
- [ ] `/robots.txt` and `/sitemap.xml` use the real domain.
- [ ] `/dev/components` returns 404.
- [ ] `MAKTORA_TEST_SITE` is not set, and `/robots.txt` lists the sitemap
      (a test site would say `Disallow: /`).
- [ ] `/api/cron/deliver` without the secret answers 401.

**A real journey, on a phone** (iPhone Safari and Android Chrome)

- [ ] Register with a real address: the confirmation email arrives in Uzbek,
      from `EMAIL_FROM`, and its link signs you in.
- [ ] Password reset email arrives and works.
- [ ] Two-step sign-in: turn it on, sign out, sign in with the code.
- [ ] Write a letter with photos, a voice note and a film; seal it; copy the
      link; download the QR code.
- [ ] Open the link on another phone: arrival, envelope, seal, letter,
      photos, voice, film, signature; leave a reaction.
- [ ] The sender sees the opening on the desk and receives the emails they
      turned on.
- [ ] A letter with a password: wrong answer refused, right answer opens.
- [ ] If Telegram is on: "Telegram orqali davom etish" → phone number → the
      bot asks for the contact and sends a code → the code signs in; the bot
      writes when a letter is opened; Settings → Account → "Send a test"
      arrives; the bot's "Maktora" menu button opens the Mini App, signed in.
- [ ] `/admin` opens for your account after two-step sign-in, and is "page not
      found" for another account.
- [ ] A scheduled letter shows its countdown and opens at its time.
- [ ] Revoke a link: the old link says "Bu xat endi mavjud emas."
- [ ] Settings → Privacy: export downloads a file; deleting a test account
      removes it.
- [ ] Vercel → Cron Jobs shows both jobs, and their last runs succeeded.

## A test site before the launch (optional)

Before the domain and the production project exist, the same Vercel project
can serve a **test site** on its free `*.vercel.app` address, using the **dev**
project (`maktora-dev`). It is for trying Maktora on real phones, not for real
users: it sends no emails, so nobody can sign up there; existing dev accounts
can sign in.

1. Vercel → **Add New → Project**, import the repository. Before **Deploy**,
   open **Environment Variables** and add (scope: Production):

   | Variable                          | Value                                                    |
   | --------------------------------- | -------------------------------------------------------- |
   | `MAKTORA_TEST_SITE`               | `true`                                                   |
   | `NEXT_PUBLIC_APP_URL`             | `https://<project-name>.vercel.app` (shown after import) |
   | `NEXT_PUBLIC_SUPABASE_URL`        | from `.env.local` (dev)                                  |
   | `NEXT_PUBLIC_SUPABASE_ANON_KEY`   | from `.env.local` (dev)                                  |
   | `SUPABASE_SERVICE_ROLE_KEY`       | from `.env.local` (dev), Sensitive                       |
   | `TOKEN_ENCRYPTION_KEY`            | from `.env.local` (dev), Sensitive                       |
   | `UNLOCK_COOKIE_SECRET`            | from `.env.local` (dev), Sensitive                       |
   | `CRON_SECRET`                     | a new random value (step 5), Sensitive                   |
   | `CONTACT_EMAIL`                   | from `.env.local`                                        |
   | `TELEGRAM_BOT_TOKEN`, `_USERNAME` | optional, the **test** bot (see "Telegram" in step 3)    |
   | `ENABLE_EXPERIMENTAL_COREPACK`    | `1`                                                      |

2. Deploy. `pnpm check:deploy` still checks every secret and the address; with
   `MAKTORA_TEST_SITE=true` it allows the missing email and says so.
3. If the address Vercel gave differs from `NEXT_PUBLIC_APP_URL`, correct the
   variable and **Redeploy**.
4. In the dev project's **Authentication → URL Configuration**, add
   `https://<project-name>.vercel.app/**` to Redirect URLs.

The test site is closed to search engines: `robots.txt` says `Disallow: /` and
every response carries `X-Robots-Tag: noindex`. Its scheduled jobs run against
the dev project, which is harmless.

**For the real launch**, replace these variables with the production ones from
step 6, and delete `MAKTORA_TEST_SITE`.

## Running it

- **Rollback:** Vercel → Deployments → a previous deployment → **Instant
  Rollback**. Database migrations only go forward, so a migration is never
  rolled back by hand: write a new one that undoes it.
- **Backups:** Supabase Pro takes daily backups; consider point-in-time
  recovery once letters matter to people. Media files in Storage are not in the
  database backups.
- **Logs:** Vercel's request logs contain letter link paths (`/letter/<token>`).
  Limit who can see the Vercel project, and keep log retention at the plan's
  default or shorter (see SECURITY.md). The app itself logs no tokens, letter
  text or addresses.
- **Keys:** if a key leaks, rotate it in Supabase or Resend, update Vercel and
  redeploy. Revoking a letter's link makes a leaked link useless.
- **Monitoring:** Vercel shows function errors and cron runs. The `email_log`
  table records every email's outcome (with hashed addresses), which shows when
  sending fails.
