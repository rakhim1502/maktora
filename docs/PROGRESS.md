# Progress

Status of each phase in the approved plan ([PHASE-0-AUDIT.md](PHASE-0-AUDIT.md)).

| Phase                          | Status                                                                      |
| ------------------------------ | --------------------------------------------------------------------------- |
| 0. Repository and design audit | ✅ Approved                                                                 |
| 1. Project foundation          | ✅ Done                                                                     |
| 2. Marketing experience        | ✅ Done, approved                                                           |
| 3. Authentication and database | ✅ Approved. Main path verified live on `maktora-dev`                       |
| 4. Letter studio               | ✅ Approved. Main path verified live on `maktora-dev`                       |
| 5. Recipient experience        | ✅ Approved. Main path verified live on `maktora-dev`                       |
| 6. Dashboard                   | ✅ Approved. Migration applied to `maktora-dev`                             |
| 7. Testing and hardening       | ✅ Approved. Retired-links migration applied to `maktora-dev`               |
| 8. Deployment                  | ✅ Prepared, awaiting review. Not yet deployed (needs the owner's accounts) |

## Phase 1: completed

**Foundation**

- Next.js 16.5.1 (App Router, Turbopack, `proxy.ts`), React 19.3, TypeScript 6 strict, ESLint 9, Prettier, pnpm 11.
- Security headers. Recipient routes (`/letter/*`) are `no-referrer`, `noindex` and `no-store`.
- Lazy, per-feature environment validation (`src/lib/env.ts`). The service-role key throws if it is read in a browser, and an ESLint rule limits where it can be imported.
- Supabase Cloud clients: browser, server (cookies), admin (server-only), and session refresh in the proxy. They are skipped cleanly when Supabase is not configured.

**Internationalisation**

- next-intl: `uz` is the default with unprefixed URLs, and `en` lives under `/en`. The browser language is ignored, so everyone starts in Uzbek and an explicit choice is remembered in a cookie.
- uz/en catalogues with identical keys. Unit tests check parity, placeholders and rich-text tags, and Uzbek orthography (‘ for oʻ/gʻ, ’ for the tutuq belgisi).
- A language switcher in the header and footer keeps the current page. (Since Phase 4 it is a plain link to the language-prefixed address, loaded as a whole page; see Phase 4.)

**Design system (E1, E2, E3, E5)**

- Tailwind v4 tokens extracted from the design. Default colours, radii, shadows, fonts, sizes and breakpoints are removed, so only design values exist.
- Self-hosted Cormorant Garamond, DM Sans and Pinyon Script (latin + latin-ext).
- Paper grain, hairlines, eyebrow labels, the underline link, focus rings, and the motion curves and durations. Reduced motion is respected globally.
- Wordmark: Mak*tora* ◆. The default seal monogram is "M". The favicon is a wax seal.

**Components**

- Stationery: `Envelope` (sealed and open, four papers, liners, addressee in script, scales with its container) and `WaxSeal` (four wax colours, 1–2 character monogram, unique gradients).
- UI: Button (four variants, three sizes, loading without width change), ButtonLink, QuietLink, TextField, TextAreaField, Switch, Checkbox, OptionRows, SegmentedControl, SwatchGroup, Chip, InlineMessage, StatusBadge, EmptyState, Toast (with undo), ConfirmDialog, Spinner.
- Layout: SiteNav (wraps like the design: logo, then menu, then actions on phones), SiteFooter, SkipLink, RecipientFrame (the 480 px recipient column with safe areas).
- Pages: the home hero (A1 section 1), localised 404, and a dev-only component gallery at `/dev/components`.

**Tests**

- Vitest: 52 tests (i18n, colours, envelope and seal, UI components, env guard, brand check).
- Playwright: 220 tests at 375, 390, 768, 1024 and 1440 px. They cover horizontal overflow, 44 px touch targets, axe (no serious or critical issues), the skip link, localised 404s, reduced motion, language switching, brand-only content, the envelope, seal and hero tilt, and every interactive component.

## Phase 2: completed

**Pages (all statically generated, in Uzbek and English)**

- Home (A1): hero, occasions ribbon, the three-act ritual, the recipient promise with a sample letter, a collection preview, the phone section and the closing call to action.
- How it works (A2): five chapters with an index (write, wrap, seal, send, open).
- Collection (A3): featured template band, occasion filters, A–Z sort, an announced result count and empty states.
- Template detail (A4): a live preview (sealed, open, letter; phone or desktop), the wax picker, specifications, "start with this template", device-only favourites and related templates. Unknown slugs return 404.
- Pricing (A5): the design's plans (single letter, Maktubdosh, Atelye) with every price unset. Prices show "Tez orada" and the monthly/yearly switch stays hidden until a subscription price exists.
- FAQ (A6): searchable (apostrophe variants are folded, so `o'` finds `o‘`), grouped by topic with an index that follows scrolling.
- Privacy and terms shells, and sign-in, registration and password-reset screens (A7).

**Data and logic**

- Templates are data (`src/features/templates/catalog.ts`). Phase 3 seeds the `templates` table from the same list.
- Plans and limits live in `src/config/plans.ts`, with prices `null`. There is no payment code.
- Auth forms use React Hook Form and the same Zod schemas on client and server. Until Phase 3 the server actions validate and then answer "not available yet". Nothing is sent or stored, and the form says so.
- Per-page metadata with canonical and hreflang links.
- `CONTACT_EMAIL` decides whether contact actions exist. With no address, the FAQ contact band, the footer link and the Atelye button are all replaced or hidden, so no link leads nowhere.

**Tests**

- Vitest: 70 tests (18 new: catalogue, wax defaults, favourites parsing, plans, FAQ search, auth schemas, contact email).
- Playwright: 627 passing (3 phone-only checks skipped on larger widths). All Phase 2 pages are checked for overflow, touch targets and axe at five widths, plus behaviour tests for the collection, template detail, FAQ, pricing and account forms.

## Phase 3: completed (offline)

**Database** ([DATABASE.md](DATABASE.md))

- Four migrations: schema (13 tables), access control (column grants and RLS on every table), the private `letter-media` bucket with its policies, and the eight templates seeded from the catalogue.
- The sign-up trigger creates the profile (name, language, time zone, all validated) and the free first-letter credit.
- Link invariants, owner checks on media, stale-save protection (`version`) and the rate-limit function are enforced in the database itself.
- Letter views record only the time. No device, IP or location is stored, as the privacy page promises.

**Accounts**

- Sign-in with password or an email link, registration, forgot and reset password, sign-out. Google and Apple appear only when enabled.
- `/api/auth/confirm` handles every email link and OAuth return, with same-site redirects only.
- `/api/auth/email-hook` sends bilingual account emails through Resend after checking Supabase's signature. Without a provider in production it reports failure rather than pretending.
- Rate limits for sign-in, registration, links and resets. No account enumeration.
- Protected pages: the proxy redirects visitors without a session, and every page verifies the user on the server.

**Product structure**

- Entitlements: a pure resolver over subscriptions and letter credits, ready for a payment provider. Until billing exists every account gets Maktubdosh limits (`PRE_BILLING_ACCESS`).
- Email and notification providers behind a channel-neutral interface (email now, SMS later).
- Security helpers: link tokens (256-bit, SHA-256 lookup, AES-GCM copy), HMAC pseudonyms, webhook signatures, safe redirects.
- Dashboard shell (D1): sidebar, phone menu, account card, the greeting and the empty archive.
- Docs: README Supabase/Auth setup, ARCHITECTURE, DATABASE, SECURITY.

**Tests**

- Vitest: 196 tests. They include 34 database tests that apply every migration to an in-memory Postgres (PGlite) and check that one user cannot read or change another's data, that anonymous visitors see only templates, that secret columns are unreadable, and that storage is private. Auth Server Actions are tested with a mocked Supabase.
- Playwright: 711 passed, 3 skipped (phone-only checks), 1 failed once: the language-switch test at 1024 px saw the new URL but not yet the new language within 5 s, under full parallel load. Repeated 75 times on its own (15 per width), it passed every time. New tests cover protected-page redirects, `next` handling, refusal of off-site redirects, expired email links, the reset page without a session and the email hook without a secret.

## Phase 4: completed (offline)

**Studio (B1–B10)**

- Routes: `/create` (S01, nothing saved until the first choice), `/create/<id>/<step>` for the nine steps, `/create/<id>/sent` (S10). One layout for all steps, so moving between them never reloads the draft. Signed-out visitors are sent to sign in.
- Chrome: header with step count and progress, the step rail (from 900 px), the save status, and the live preview (phone or desktop) that follows each step's moment.
- Steps: occasion (with custom), recipient (link or email delivery), letter (Tiptap pages with pauses and photos, writing prompts, serif or sans, sign-off, place and date), media (photos with captions, drag or button reordering, progress, compress-and-retry; voice note recorded or uploaded, with transcript; short film), theme (base template, paper, liner, wax, monogram, opening style), surprise (five kinds, three reveal moments), privacy (password or secret question, scheduled reveal in a chosen city's time zone, link expiry, notifications), preview (ten moments on phone, tablet and desktop, reduced-motion switch), review (everything at a glance, blockers with "Tuzatish" links, notification choice, seal).
- Sent page: the sealed envelope, copy link, WhatsApp, Telegram, email and native share (no SMS), a QR code with PNG download, and a printable card.

**Data and logic**

- Migration `20261218100000_studio.sql`: S07's expiry choices, email delivery bookkeeping, `letter_surprises`, and triggers that freeze a letter and everything in it once it is opened.
- Autosave: changed fields only, 800 ms after the last change, guarded by the letter's version, backed up in `localStorage`, retried on failure. A refresh restores unsaved words.
- Uploads: signed one-time URLs to the owner's folder; the server checks the real bytes before accepting a file. Photos are re-encoded in the browser, which strips EXIF/GPS.
- Locks hashed with Argon2id; sealing creates the 256-bit link (hash and encrypted copy only), consumes a credit when billing is live, and sends the emails it promised.
- `/api/cron/deliver`: scheduled recipient emails with limited retries, and the sender's "your letter is open" email, each sent at most once.
- A browser-only demo studio at `/dev/studio`, clearly marked as a development fixture.

**Tests**

- Vitest: 281 tests. New: 39 unit tests (documents, steps, themes, schedules and time zones, locks, readiness, media sniffing, sharing, Uzbek dates), database tests for the studio migration on PGlite, 31 integration tests for the draft, lock, upload and sealing actions, and 4 for the scheduled job.
- Playwright: 939 passed, 6 skipped (phone-only checks and the step rail, which appears from 900 px). New: the full studio flow from occasion to the sent page, review blockers, restoring words after a refresh, rail links, the sign-in requirement, the English studio, and 10 studio pages checked for overflow, touch targets and accessibility at five widths.

**Fixed: language switching.** The intermittent failure first seen in Phase 3 recurred (the address changed to Uzbek but the page stayed English). A trace showed the Uzbek page did arrive, but a soft navigation that changes the root layout (`<html lang>`) was not always applied. The switcher is now a plain link to `/uz/…` or `/en/…`: the proxy stores the choice in the cookie and redirects, and the page loads whole. Before the change the test failed 6 times in 100 runs; after it, 100 of 100 passed. It also works without JavaScript.

## Phase 5: completed (offline)

**The recipient's letter (C1–C10)**

- `/letter/[token]`: every access rule decided on the server before anything is sent (not found, revoked, expired, not yet, locked, open). A malformed token never reaches the database; a database failure shows a calm "can't be opened right now".
- Screens: arrival (with the lock: question or password, attempts counted down to the sender's hint), sealed envelope (sound on/off, "read without ceremony"), wax seal (press and hold one second, or one tap with reduced motion, or Enter), opening (two folds, one fold or ribbon), unfolding, the letter (pages, "Aa" size kept on the device, ink-in on first reading), photos (swipe, arrows, dots, keyboard), voice and film (waveform, read-along transcript, silent film), the surprise (inner envelope, hidden page, scratch card, gift code with copy, countdown; "Tayyormisan?" when the sender asked), and the signature with a reaction and optional reply. No "keep this letter" (out of the MVP).
- Not yet / gone screens: the sealed envelope with a countdown that asks the server again at zero; plain messages for unknown, revoked, expired and unavailable links, with nothing of the letter.
- Media links are fetched only when the recipient reaches photos or voice, valid 30 minutes, re-requested once if they lapse.
- The studio's preview (S08) now shows the real screens, drawn at 390×844, 834×1112 or 1440×900 and scaled into the frame; moving inside the ceremony moves the list. Nothing is recorded or sent from it.
- `/letter/sample`: the design's Leyla/Amir letter in both languages, labelled as a sample (replies are not sent). The marketing links to it now work.

**Server**

- `unlockLetterAction`, `openLetterAction`, `recordEventAction`, `sendReactionAction`, `recipientMediaAction`, each re-checking the link. Rate limits per letter and per IP. Signed unlock and attempt cookies. First opening recorded once (race-safe), 24-hour "after first open" expiry, "opened" and "reaction" emails to the sender (best effort, in their language).

**Also fixed**

- The studio's occasion choice switched its radio group from uncontrolled to controlled (a React warning in Phase 4 code).

**Tests**

- Vitest: 339 tests. New: 26 unit tests (access rules, surprise timing, unlock and attempt cookies, ceremony order, signatures, countdowns, the preview's letter) and 31 integration tests for the recipient loader and actions (hash-only lookup, every denied state sending no content, unlock right/wrong/hint/lock changed/rate limited, first opening once with expiry and email, analytics off, the sender's own visits, events, replies, media links).
- Playwright: the sample letter from arrival to signature; replying (including a failed send that keeps the words); the question lock to its hint and the right answer; a wrong password; not yet; revoked, expired, not found and unavailable; a real unknown link and its headers; reduced motion; the keyboard; English; and every ceremony screen checked for overflow, 44 px targets and accessibility at all five widths. Seven recipient pages added to the responsive checks.
- Last full run on a fresh build: 1,145 passed, 6 skipped, 4 failed. The 4 were the every-screen check timing out after nine axe scans; with a longer time limit the recipient spec then passed 70 of 70 at all five widths.
- The browser tests now run with empty Supabase settings, so they never reach the dev project even when `.env.local` holds its keys.

## Phase 6: completed (offline)

**The desk (D1–D8)**

- D1 archive: greeting, next opening with countdown, recent events (opened, replied, delivered), the waiting draft, the shelf, and a search that leads to the lists.
- D2–D5 lists, plus "Muhrlangan" (every sealed letter) and "Olib qo‘yilgan" (put away): 20 per page, counts per tab, search by title, recipient or occasion. Drafts show where they were left; scheduled letters show the opening in the letter's own time zone, its lock and delivery, and a "soon" band; opened letters show reading time and the latest written reply.
- Every row has a menu: continue or edit, details, preview, copy link, QR code (SVG and PNG download), duplicate, new link, revoke, put away or bring back, delete, each with a confirmation where it cannot be undone.
- D6 letter details: opens, time with the letter, photos seen, voice and film plays, the first evening moment by moment, where the reader lingered, and every written reply in full. `/letters/analytics` opens the latest opened letter.
- D7 account: name, email change by confirmation link, signature style, notifications (opened, replies, the new evening-before reminder), plan.
- D8 privacy: what recipients see, what the sender sees (opening only / moments too / nothing), retention (never, one year or 30 days after opening), two-step sign-in, export of everything as one JSON file, account deletion with typed confirmation.
- Letter titles come from the first sentence of the first page.

**Server**

- Queries read as the user through RLS; actions prove ownership as the user before any service-role write, and pin those writes to the owner.
- New migration `20261219100000_dashboard.sql`: reminder columns, the `stage_time` event, list indexes, and two-step sign-in enforced by restrictive RLS policies.
- Two-step sign-in (TOTP): set up, confirm, turn off with a code, and the `/login/verify` step after the password.
- Recipient pages now record time per moment (full analytics only) and say at the signature what the sender will see. The "opened" email also follows the sender's account setting.
- Scheduled jobs: the evening-before reminder (in `/api/cron/deliver`) and `/api/cron/housekeeping` for retention.
- `/dev/dashboard/[view]`: every desk screen over made-up letters held in memory (development fixture), for the browser tests.

**Fixed along the way**

- Changing the email to the same address in different upper/lower case no longer sends a confirmation.
- On phones, screen-reader-only text inside the tables widened the page; tables now scroll inside their own box, as the design's responsive notes say.

**Tests**

- Vitest: 398 tests. New: 19 unit tests (letter states, search input, titles, activity summary, privacy switches, delete phrase, reminder timing, retention, reminder email, fixture lists), 11 dashboard action tests, 10 settings and two-step tests, 5 cron tests (reminders, retention), 3 recipient tests, 1 studio test, and the database tests for reminders, moment times, opened letters and two-step enforcement.
- Playwright: revoke and new link, cancel, copy link and QR download, delete a draft, put away, archive, details, privacy switches, typed deletion, export, two-step setup, English, and `/login/verify` without a session; nine desk pages added to the overflow, 44 px and accessibility checks at all five widths.
- Last full run on a fresh production build (2026-12-19): 1,389 passed, 6 skipped, 0 failed.

## Phase 7: completed

**Security**

- Content-Security-Policy on every response, in two tiers: a per-request nonce with `'strict-dynamic'` on the pages that show people's words or accounts (letter, studio, desk, settings, `/login/verify`, dev fixtures), and `'self'` plus inline scripts on the prerendered marketing and sign-in pages, which show no user content. No frames either way, no plugins, forms only to this site, Supabase, Google and Apple. Tests fail on any CSP violation.
- The desk layout is forced dynamic, so its pages get a nonce (they were being prerendered in a build without Supabase).
- Rate limits reviewed: every sensitive endpoint is covered. Logs reviewed: no tokens, passwords, answers, letter text or addresses. Hosting access logs do record `/letter/<token>` paths; SECURITY.md says how to limit that.
- **Retired links** (migration `20261220100000_retired_links.sql`): a revoked, replaced or deleted link now says "Bu xat endi mavjud emas." as D08 promises, instead of "we could not find this letter". Found by the live check. Only the link's hash is kept.

**Performance** (390 px phone, slow 4G 1.6 Mbps / 150 ms, 4× CPU, production build)

| Page             | LCP before | LCP after | CLS before | CLS after |
| ---------------- | ---------- | --------- | ---------- | --------- |
| `/`              | 1.4 s      | 1.5 s     | 0.288      | 0         |
| `/templates`     | 3.65 s     | 2.4 s     | 0.289      | 0         |
| `/login`         | 3.76 s     | 2.4 s     | 0          | 0         |
| `/letter/sample` | 1.87 s     | 1.85 s    | 0.002      | 0.002     |

- The layout shift: the phone menu wrapped onto two rows in the fallback font and snapped back when DM Sans arrived (48 px). On phones the links now spread across their row and fit in either font down to 360 px.
- The paper grain is now a lossless WebP (39 KB instead of 107 KB, same visible pixels) and is preloaded; it was the largest paint on `/templates` and `/login`.
- Client components receive only their route's messages: the sample letter's HTML went from 112 KB to 41 KB, `/pricing` from 141 KB to 82 KB, `/` from 208 KB to 150 KB.
- Fonts (287 KB) stay as designed: the envelope's script and the italic wordmark are above the fold.

**Live check on `maktora-dev`** (`pnpm test:live`, 2026-12-19)

- Worked on the real project: sign-in, the studio from occasion to seal, a photo upload to private storage (stored at the owner's path), sealing (only the hash stored), the recipient opening the link, the signed photo loading, the opening appearing on the desk, and revoking.
- First runs stopped at "the old link says it no longer exists" (the bug above). After the migration was applied (2026-12-19), the whole run passed, including the closed-link page and deleting the account through Settings. The throwaway account was removed each time (no `maktora-live-` users left).

**Tests**

- Vitest: 414 tests (new: CSP, retired links in the database, the recipient's answer for a closed link).
- Playwright: CSP and nonce checks, a missing-message check on every page, and the phone menu font-swap check. Last full run on a fresh production build (2026-12-19): 1,446 passed, 9 skipped, 0 failed.

## Phase 8: prepared (not yet deployed)

- `docs/DEPLOYMENT.md`: the production Supabase project, migrations, Auth (URLs, email confirmation, TOTP, the Send Email hook), Resend and DNS, the app's secrets and what rotating each one does, the Vercel project and its variables, preview deployments, the domain, scheduled jobs, a launch checklist, and running it (rollback, backups, logs, keys, monitoring).
- `vercel.json`: install and build commands, region `fra1` (next to Supabase Frankfurt), and the two scheduled jobs on schedules every Vercel plan accepts (deliver daily at 19:00 Tashkent, housekeeping at 03:30). On Pro, deliver should run every 5 minutes.
- `pnpm check:deploy` (`scripts/check-deploy.mjs`): runs before every Vercel build and stops a production build when a setting is missing or wrong (non-https address, weak or repeated secrets, no email provider, a secret under a `NEXT_PUBLIC_` name, dev routes on). It prints names, never values. 7 unit tests.
- `/robots.txt` (private paths closed to crawlers, in both languages) and `/sitemap.xml` (public pages with their English twins). Two browser tests.
- Removed `RESEND_WEBHOOK_SECRET`, a placeholder no code used.
- Checks at the end of Phase 8 (2026-12-19): typecheck, lint, formatting and brand check clean; Vitest 421 passed; Playwright on a fresh production build 1,456 passed, 9 skipped, 0 failed; `pnpm test:live` on `maktora-dev` passed.
- Not done, because it needs the owner's accounts: the Vercel project, the `maktora-prod` Supabase project, the domain and Resend. The plan's "dry run against a staging Supabase project" was done with `maktora-dev` standing in: a production build against it passed the whole live journey.

## Testing on dev (2026-12-22)

- Live checks extended (`tests/live/live-extras.spec.ts`): voice note and film, question lock, the whole ceremony, a written reply read on the desk, a scheduled letter before and after its time, and two-step sign-in. Small generated media fixtures live in `tests/live/fixtures/`.
- **Fixed:** saving a lock bumped the letter's version on the server, but the studio kept the old one, so the next autosave was refused as "changed in another window" and sealing failed. The lock action now returns the new version, the studio adopts it, and pending autosaves finish before a lock is saved. The demo studio now bumps the version the same way, and the studio browser test edits a field after the lock, so this cannot come back unnoticed.

## Test site mode (2026-12-22)

- `MAKTORA_TEST_SITE=true` lets the app run on a `*.vercel.app` address with the `maktora-dev` keys and no email provider, for trying it on a phone before the real launch. The deploy check then allows a missing Resend key (with a warning) but keeps every other rule.
- A test site is closed to search engines: `/robots.txt` disallows everything, the sitemap is empty, and every response carries `X-Robots-Tag: noindex, nofollow, noarchive`. Verified on a production build.
- Sign-up emails do not go out on a test site, so it is used with an account that already exists on `maktora-dev`.
- Setup steps: docs/DEPLOYMENT.md, "A test site before the launch". Remove the variable for the real launch; the launch checklist says so.

## Telegram sign-in and bot notifications (2026-12-22)

- "Telegram orqali davom etish" on sign-in and registration opens `/login/telegram`: the phone number, then the Maktora bot (the person shares their own contact; the number must match) sends a 6-digit code, then the code on the site signs in or makes the account. No email needed. This replaced a first version built on Telegram's OpenID Connect, at the owner's request.
- Notifications (sealed, opened, reply, reveal, reminder) go through the Maktora bot to Telegram accounts, by email to others; the channel can be chosen in Settings → Account. A blocked bot falls back to email.
- Settings → Account: link Telegram (the same phone-and-code steps) and unlink it, choose the channel, open the bot, send a test; Telegram accounts can add an email through a signed link.
- The bot's webhook and menu button are set automatically when a server starts. Only `TELEGRAM_BOT_TOKEN` and `TELEGRAM_BOT_USERNAME` are needed.
- Telegram Mini App (`/tg`): the bot's menu button, its welcome and the buttons under notifications open Maktora inside Telegram, signed in from Telegram's signed launch data. In Telegram Web (a frame, where sign-in cookies are blocked) the page offers to open the site in the browser instead.
- Privacy page: the phone number is only compared, never stored; the Telegram ID and name are kept.
- Migrations `20261223100000_telegram.sql`, `20261224100000_telegram_phone_login.sql`. Tests: `tests/unit/telegram.test.ts`, `tests/integration/telegram-{flow,settings,database}.test.ts`.

## Admin panel (2026-12-22)

- `/admin` for the owner: overview (totals, 30 days of new accounts, sealed and opened letters, a week of notifications, what is configured), accounts (search, details, block, give a letter or a plan), letters (find a reported link, close it, allow it again), and a log of every change.
- Only accounts in `ADMIN_ACCOUNTS`, only after two-step sign-in; "page not found" to everyone else. No letter's title, words or recipient is shown.
- A sender whose letter Maktora closed is told so when they ask for a new link.
- Migration `20261225100000_admin.sql`: tested on PGlite and applied to `maktora-dev` (2026-12-22); types regenerated from it. Not yet on a production project.
- Tests: `tests/unit/admin.test.ts`, `tests/integration/admin-{actions,database}.test.ts`, `tests/e2e/admin.spec.ts`; the screens are in `responsive.spec.ts`.

## Known issues and gaps

- **Supabase Cloud: verified except email.** All ten migrations are applied on `maktora-dev`. `pnpm test:live` (2026-12-22, 4 tests) covers sign-in, the studio, photo, voice and film uploads, a question lock, a scheduled reveal, sealing, the full ceremony with the wax seal, a written reply, the desk, revoking, two-step sign-in with a real authenticator code, and account deletion. Not yet tried: sign-up and its email links, and the email hook (no email provider on dev yet). The `email_change` hook mapping must still be confirmed.
- Favourites are kept on the device (localStorage) until accounts exist.
- No brand photography yet: the hero frame and the featured template band use stand-ins.
- Privacy and terms are short shells. The full legal text needs the owner's legal details.
- The "most opened" sort in the collection is left out until real opening data exists.

- The live preview beside each studio step still uses sketches; the full preview (S08) shows the real screens.
- Emails have not been tried for real: no Resend key yet, so every email reports "not sent".
- Ceremony sounds are synthesised in the browser (no audio files); they are off by default.
- The sample letter has no photos or voice note, because there is no brand photography yet.
- HEIC photos are converted only where the browser can decode them (Safari); elsewhere the sender is asked to choose a JPEG.
- On Vercel Hobby, scheduled emails go out once a day; every 5 minutes needs Pro.
- Abuse reporting for public links needs a design screen first.
- Drafts are not deleted automatically, however old.

## Next

1. Open the test site on Vercel (docs/DEPLOYMENT.md, "A test site before the launch") and try it on a phone.
2. Create the accounts and follow docs/DEPLOYMENT.md: `maktora-prod` on Supabase (Pro), Resend with the domain, the Vercel project, the domain.
3. Add a Resend key to the dev project too, and try a real sign-up and the account emails.
4. Work through the launch checklist on a phone.
5. Still waiting for content: brand photography, the full privacy and terms texts, prices.
