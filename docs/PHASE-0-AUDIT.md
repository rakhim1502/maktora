# Maktora — Phase 0: Repository & Design Audit

Status: **approved 2026-12-16** · Phase 1 authorised

---

## 0. Approved decisions (these supersede anything below that conflicts with them)

| # | Topic | Decision |
|---|---|---|
| 1 | **Language** | Bilingual from day one: **Uzbek (`uz`) is the default** and English (`en`) is secondary. Everything is translated in both languages: UI copy, validation, emails, buttons, errors and the recipient experience. There is a user-facing language switcher. Uzbek follows the design's orthography: `‘` (U+2018) for oʻ/gʻ and `’` (U+2019) for the tutuq belgisi. |
| 2 | **Brand** | **Maktora** everywhere. The wordmark is `Mak` + *`tora`* (burgundy italic; gold-on-dark italic in the footer) + a 6px antique-gold diamond, and the default monogram is **"M"**. All SecretLink naming is removed from the app. The visual identity is otherwise unchanged. |
| 3 | **Delivery** | **No SMS in the MVP.** The MVP supports copy link, WhatsApp, Telegram, the native Web Share sheet and email notifications. A `NotificationProvider` abstraction with channels (`email` now, `sms` later) lets Eskiz or another provider plug in without restructuring. The B2 "how will it reach them" step shows only the supported channels. |
| 4 | **Supabase** | **Cloud only, with no Docker and no local Supabase.** Separate **dev** and **prod** Supabase Cloud projects. Credentials live only in env vars: `.env.local` for dev and Vercel env for prod. Migrations are applied with the Supabase CLI (a dev dependency, run through `npx`) via `supabase link` + `supabase db push`, per project. Integration tests run against the dev project. |
| 5 | **Plans** | As designed: **free first letter · Single letter · Maktubdosh (subscription) · Atelye (custom)**. Prices are configurable and **blank** until provided. There is no payment processing. The entitlement and subscription architecture is isolated behind a `BillingProvider` interface. |
| 6 | **Keep this letter** | **Out of the MVP.** Recipients never need an account. The C10 "keep" action is not shown, and the schema leaves room for a future `received_letters` table. |
| 7 | **Priorities** | The design reference (`design-reference/`, 48 screens) is the single source of truth for visuals. No designed functionality is removed without approval. **The mobile recipient experience has the highest implementation priority.** |

---

## 1. Repository audit

| Item | Finding |
|---|---|
| Existing code | None. `d:\IT\Projects\Maktora` was empty. It is not a git repository yet. |
| Existing packages | None. |
| Toolchain | Node 26.14, npm 11.21, pnpm 11.17, git 2.53, Docker 29.6. No Supabase CLI installed globally (it will be added as a dev dependency). |
| Added during audit | `design-reference/` holds all 48 artboards from the approved canvas, plus `canvas.json` and `assets/paper-grain.png`. This is a read-only reference, not app code. |

Nothing existing will be overwritten.

---

## 2. Design reference audit

Source: claude.ai Design canvas `af4f334f-…` (version `1797441799-16fb`). I read all 48 artboards in full: markup, inline styles, CSS and interaction scripts.

### 2.1 Key facts about the design

1. **The canvas is branded "SecretLink", not Maktora.** The wordmark is `Secret<em>Link</em>` in Cormorant at 30px, with "Link" in burgundy italic and a 6px gold diamond after it. The default wax monogram is "S".
2. **All copy is in Uzbek (Latin script).** The sample data is Uzbek too: Tashkent, +998 phone numbers, Leyla and Amir. `<html lang="uz">`.
3. **The design is complete and production-minded.** It contains tokens, component states, motion tokens, a11y rules, responsive rules, edge cases and user-flow maps. These rules can be implemented as written.

### 2.2 Screen inventory (7 canvas pages)

| Page | Artboards | Maps to route |
|---|---|---|
| **A · Marketing** | A1 Home · A2 How it works · A3 Collection · A4 Template detail · A5 Pricing · A6 FAQ · A7 Sign in / Register | `/`, `/how-it-works`, `/templates`, `/templates/[slug]`, `/pricing`, `/faq`, `/login`, `/register` |
| **B · Studio** (9 steps + done) | B1 Occasion · B2 Recipient · B3 Letter editor · B4 Photos & media · B5 Paper & wax · B6 Surprise · B7 Lock & time · B8 Live preview · B9 Review & send · B10 Sealed & shared | `/create/[letterId]/[step]` |
| **C · Recipient** (390×844 mobile-first) | C1 Arrival + secret question · C2 Sealed envelope · C3 Wax seal (press-and-hold) · C4 Envelope opening · C5 Letter unfold (3D folds) · C6 Message · C7 Gallery · C8 Voice & film · C9 Hidden surprise · C10 Signature & reaction | `/letter/[token]` (one route, staged client experience) |
| **D · Dashboard** | D1 Overview ("Personal archive") · D2 All letters · D3 Drafts + delete dialog · D4 Scheduled · D5 Opened · D6 Letter detail/analytics · D7 Account · D8 Privacy | `/dashboard`, `/letters`, `/letters?status=…`, `/letters/[id]`, `/settings/account`, `/settings/privacy` |
| **E · Design system** | E1 Foundations · E2 Components & states · E3 Motion & a11y · E4 User flows & edge cases · E5 Responsive | → design tokens and component library |
| **Shared parts** | SiteNav · SiteFooter · Envelope · WaxSeal · StudioRail · LivePreview · DashNav | → shared React components |
| Page 7 | One empty hand-made artboard | ignored |

### 2.3 Extracted design tokens (from E1, E2, E3)

**Colour: six brand colours**

| Token | Hex | Use |
|---|---|---|
| `ivory` | `#F5F0E7` | page background |
| `burgundy` | `#642B3B` (hover `#4E2130`, link hover `#4A1F2B`) | primary action, wax, emphasis |
| `ink` | `#292522` | text, rules, night backgrounds |
| `gold` | `#B49A70` | **decoration only** (2.3:1 on ivory) |
| `rose` | `#DCC7C1` | warm backgrounds, picture slots |
| `linen` | `#E7E0D5` | secondary background, ribbons |

**Colour: working tones**: paper `#FBF8F2` · gold-ink `#6E5836` (small gold text, 5.0:1) · gold-heading `#8E7449` (≥24px numerals) · ink-muted `#5E5650` (6.3:1) · panel `#EFE8DD` · error `#9B2C2C` · success `#2F5D46` · warning `#8A5513` · gold-on-dark `#D9C29A`.

**Typography**
- *Cormorant Garamond* (400/500/600, italic) is used for everything read with feeling: display 96/0.98 (−1.5%), H1 56/1.0, H2 44/1.05 with an italic turn, letter body 22/1.55.
- *DM Sans* (opsz, 400/500/600) is used for every control: UI 16/1.65, small 13–14/1.5, label 11–12 at 500, uppercase, +16% tracking.
- *Pinyon Script*, at 30px or larger, is used **only for signatures**.

**Space, grid and surface**: a 4px rhythm on the scale 4/8/12/16/20/24/32/40/56/72/96/128. Sections are 104–128 apart, groups 24–40, and elements 8–16 inside. The grid has 12 columns, max width 1280, gutters `clamp(20px, 5cqi, 80px)`, and gaps of 24–56. Radius is **2px** for buttons and fields, and 50% only for seals and avatars. There is one shadow, "paper lift": `0 30px 50px -36px rgba(41,37,34,.5), 0 0 0 1px rgba(41,37,34,.08)`, used only on sheets and envelopes. Hairlines are 14% ink. A **paper grain texture** (320px tile) sits on every background.

**Motion tokens (E3)**: instant 150ms (hover, focus) · quick 250ms (toggles, chips) · settle 350–600ms (dialogs, slides) · ceremony 0.9–1.8s (envelope, flap, unfold, signature). There are two curves: *paper* `cubic-bezier(.2,.7,.2,1)` and *fold* `cubic-bezier(.45,.05,.2,1)`. The *ink* effect is ease-out plus a 2px→0 blur. **Overshoot, spring and bounce are never used.** E3 also gives a reduced-motion alternative for every ceremony moment.

**Components (E2)**: Primary, secondary, danger and quiet-link buttons, each in 6 states. Buttons are 48px tall on desktop and 52px on recipient screens; a loading button keeps its width and its label turns into a present-tense verb. Fields always show their label, with help text below and an error that explains. The set also has option rows, switches, segmented controls, chips, swatches (the selected ring is ink, so selection never relies on colour alone), inline messages, a toast with undo, and a confirm dialog with the safe choice first, focus on the safe choice and Esc to close. There are status badges and empty states.

**Accessibility rules (E3)**: contrast ≥4.5:1. Touch targets are at least 44px, and 52px for primary actions on recipient screens. The focus ring is 2px with a 3px offset: burgundy on light backgrounds, light gold on dark ones. Live regions announce save, upload, copy and reply. "Aa" text sizing appears on every letter, and layouts hold at 200% zoom. "Read without ceremony" appears on C1 and C2. No timers pressure the reader.

**Responsive rules (E5)**: phone 360–599 (single column, nav under logo, studio rail hidden with live preview after the form, dashboard nav becomes a top bar, tables scroll in their box) · tablet 600–1023 (studio rail hidden under 900) · desktop 1024+ (max 1280; rotated objects only at tablet and up). The **recipient experience is designed at 390×844 and centres as a 480px column on larger screens.**

### 2.4 Product features in the design that go beyond the written spec

These are design decisions, so I plan to implement them as the design shows:

| Design feature | Where | Implementation note |
|---|---|---|
| **Three lock types:** none / password / **secret question** with several accepted answers and a hint after 3 wrong tries | B7, C1 | Answers are normalised (case, spaces, Uzbek apostrophes ‘ ’ ʻ) and then hashed with Argon2id, like passwords. Attempts are rate-limited. |
| **Reveal in the recipient's time zone** ("Leyla · Tashkent" or "Me · Istanbul") | B7, D4 | Store the UTC instant plus the IANA `reveal_timezone`. |
| **Expiry policy:** never / 30 days after first open | B7 | `expiry_policy` plus a computed `expires_at` when the letter is first opened. |
| **"Not yet" state:** sealed envelope with a countdown and no words | B7, LivePreview | The server returns only the envelope DTO before the reveal time. |
| **Press-and-hold wax seal** (~1s ring fill), with "Open without holding" for a11y | C3 | |
| **Three opening styles:** seal + flap + two folds / one fold / untied ribbon roll | B5 | Theme config. For the MVP I'll build "two folds" in full; the other two use the same engine with fewer stages. |
| **Rich letter editor:** bold, italic, **"pause" (to‘xtam)**, signature, inline photo, Cormorant/DM Sans font choice, word count and reading time, starter phrases per occasion | B3 | Restricted document JSON (see §4.4). |
| **Multi-page letters** ("page 1 of 4") | C6, B3 | These pages are the spec's **chapters**. |
| **Photo captions**, voice note **with transcript** ("read along"), film up to 60s (muted until tapped) | B4, C7, C8 | |
| **Surprise:** 3 kinds, 3 reveal moments (after reading / after photos / at a set time), optional "Are you ready?" | B6, C9 | |
| **Reactions:** 4 preset chips plus an optional written reply | C10 | |
| **"Keep this letter"** to the recipient's own archive | C10 | Needs a recipient sign-in. I'll **defer it to post-MVP** (see questions). |
| **Engagement moments:** times opened, time spent, photos viewed, audio plays, where they lingered, re-opens. No location or device is ever recorded, and the recipient is told | D6, D8 | A `letter_events` table. The sender can turn it off in privacy settings. |
| **Delivery channel:** SMS / email / just a link, with a phone-number validator for +998 | B2, B10 | See questions. |
| **Share sheet:** WhatsApp, Telegram, email and Messages, a QR card download and a print view | B10 | Share intents are plain URLs (no provider needed). |
| **Neutral link preview:** "A private letter is waiting for you" in chats, with no names | D8, A1 | Generic OG metadata on `/letter/[token]`. |
| **Account:** magic link **and** password; Google and Apple OAuth | A7 | OAuth buttons render **only if configured**, so no button is dead. |
| **Account settings:** signature style, notification preferences, plan | D7 | |
| **Privacy settings:** retention (never / 1 yr / 30 days after open), data export (zip), delete account with a typed confirmation phrase, 2FA | D8 | Export and retention need a background job. 2FA uses Supabase MFA (TOTP). |
| **Pricing** with placeholders `[NARX]` ("[PRICE]"): *Single letter* · *Maktubdosh* (subscription) · *Atelye* (custom). The first letter is free | A5, D7 | Entitlement architecture only. No payments (per spec). |

### 2.5 Template catalogue (data-driven seed from A3)

| Name | Occasions | Tier | Paper | Liner | Wax |
|---|---|---|---|---|---|
| Oq ahd | Anniversary | Atelye | `#F1EADF` | `#642B3B` | `#642B3B` |
| Nokturn | Long distance | Included | `#2F2A27` | `#B49A70` | `#B49A70` |
| Atirgul albomi | Birthday | Included | `#E8D6D0` | `#642B3B` | `#7A2E40` |
| Zig‘ir maktub | Thanks · Apology | Included | `#E7E0D5` | `#292522` | `#292522` |
| Tun ahdi | Anniversary | Atelye | `#3A2A2E` | `#D9C29A` | `#B49A70` |
| Ilk qor | Just because | Included | `#F7F4EE` | `#B49A70` | `#B49A70` |
| Kichkintoy | New baby | Atelye | `#EFE3DC` | `#B49A70` | `#B49A70` |
| Katta dasturxon | Thanks | Included | `#DCC7C1` | `#292522` | `#642B3B` |

Previews are generated live from the `Envelope` component using each template's `theme_config`, so no preview images need to be produced. The `preview_image` column stays for future photography.

### 2.6 Missing design assets and undesigned states

| Gap | Proposed handling |
|---|---|
| **Maktora wordmark** | Same construction as the design: `Mak<em>tora</em>` in Cormorant 30px with the gold diamond. Default monogram "M". **Needs your OK.** |
| Hero photo (A1) and feature photo (A3), "wax seal on cotton paper in window light" | These are picture slots in the design. I'll ship the illustrated envelope composition and leave a slot for your photography. |
| Forgot / reset password, email verification landing | Built from the A7 layout and components. |
| Recipient error states: expired, revoked, not found, too many attempts | Built from the C1 layout and E4 copy tone ("gently, when things go wrong"). |
| "Archived" and "Published" dashboard views | These reuse the D2 list as filter tabs. |
| About page, Terms, Privacy policy, 404/500 | Built from A6's layout. Legal text needs your content. |
| Transactional emails (verify, reset, published, scheduled, recipient notice) | Built in the design language (ivory, Cormorant, burgundy). |
| OG / social image, favicon | Generic sealed envelope with the "M" seal. |
| Dashboard and studio on phone and tablet | No mockups exist, so I follow E5's written rules. |

---

## 3. Proposed architecture

### 3.1 Stack (versions are pinned at Phase 1 after checking the latest stable releases)

- **Next.js** (App Router, latest stable) · **React 19** · **TypeScript strict** · **Tailwind CSS v4** with `@theme` tokens from §2.3
- **motion** (`motion/react`), lazy-loaded only on recipient and studio routes
- **React Hook Form + Zod**, with shared schemas used by both client and server
- **Supabase**: Postgres, Auth, Storage and RLS, through `@supabase/ssr`
- **Tiptap** (studio only, dynamically imported) with a whitelist of extensions limited to paragraph, bold, italic, pause and photo reference
- `@node-rs/argon2` (passwords and secret answers) · `qrcode` (QR SVG/PNG) · `date-fns` + `@date-fns/tz` · `next-intl` (if bilingual, see Q1)
- **Resend**, behind an `EmailProvider` interface with a dev fallback that logs to the console and records the send as *not sent*
- **Vitest** (unit and integration) · **Playwright** (E2E at 375/390/768/1024/1440)
- shadcn/ui is used **only** for headless primitives (Dialog, Switch, Tabs) and restyled fully to the tokens. Radix itself provides the a11y.

### 3.2 Folder structure

```
src/
  app/
    (marketing)/        page.tsx, how-it-works/, templates/, templates/[slug]/, pricing/, faq/, about/, legal/
    (auth)/             login/, register/, forgot-password/, reset-password/, auth/callback/
    (dashboard)/        dashboard/, letters/, letters/[id]/, settings/account/, settings/privacy/
    create/             page.tsx (new draft) → [letterId]/[step]/
    letter/[token]/     page.tsx (server gate) + client ceremony
    api/
      uploads/          sign/ + confirm/
      letters/[token]/  unlock/, events/, reactions/
      cron/             reveal-notifications/  (secret-protected)
      webhooks/         resend/ (signature-verified)
  components/  layout/ navigation/ marketing/ dashboard/ editor/ recipient/ envelope/ gallery/ forms/ ui/
  features/    auth/ letters/ media/ templates/ scheduling/ analytics/ reactions/ billing/
               (each one: schemas.ts · actions.ts (server) · queries.ts (server) · services/ · types.ts)
  lib/         supabase/{server,browser,admin}.ts · security/{tokens,crypto,hash,rate-limit}.ts
               validation/ · email/{provider,resend,dev,templates}/ · storage/ · utils/ · env.ts (Zod-validated)
  hooks/  types/  config/{plans.ts, media-limits.ts, occasions.ts}
  i18n/        messages/uz.json, en.json  (if bilingual)
supabase/  migrations/  seed.sql  config.toml
tests/     unit/ integration/ e2e/
docs/      ARCHITECTURE.md DATABASE.md SECURITY.md DEPLOYMENT.md PROGRESS.md
```

### 3.3 Database (normalised, UUID PKs, `timestamptz`, RLS on every table)

The spec's tables, plus the columns and tables the design requires:

- **profiles**: id (= auth.users.id), display_name, avatar_url, signature_style, notification prefs, privacy prefs (analytics_level, retention_policy, hide_names_in_preview), timestamps
- **letters**: id, owner_id, status (`draft | scheduled | published | revoked | archived`), current_step, occasion, occasion_custom, recipient_name, recipient_email?, recipient_phone?, delivery_channel, title, signature, sender_display_name, font_style, template_id, theme_overrides jsonb, lock_type (`none | password | question`), password_hash?, lock_question?, lock_hint?, **public_token_hash** (unique), **token_ciphertext** (see §4.1), scheduled_at, reveal_timezone, expiry_policy, expires_at, first_opened_at, published_at, revoked_at, archived_at, notify_on_open, timestamps
- **letter_chapters**: id, letter_id, title?, content (validated doc JSON), sort_order (these are the letter pages)
- **letter_lock_answers**: id, letter_id, answer_hash (one row per accepted answer)
- **letter_surprises**: id, letter_id, kind, content, reveal_moment, reveal_at?, ask_ready
- **letter_media**: id, letter_id, owner_id, media_type, storage_path, original_filename (sanitised), mime_type, file_size, width, height, duration_seconds, caption, transcript, status (`pending | ready | failed`), sort_order
- **templates**: id, name, slug, description, preview_image?, theme_config jsonb, tier, occasions text[], is_active, sort_order
- **letter_views**: id, letter_id, opened_at, device_category? (phone, tablet or desktop only)
- **letter_events**: id, letter_id, view_id, type (`seal_broken | read_to_end | photo_viewed | audio_played | video_played | surprise_opened`), value jsonb, created_at. Respects the sender's analytics setting.
- **letter_reactions**: id, letter_id, reaction_type, message?, created_at
- **plans / subscriptions / entitlements**: plan catalogue plus per-user grants (`letters_remaining`, `max_photos`, `video`, `templates_tier`…). There is no payment code: a `BillingProvider` interface stays unimplemented until Stripe or a local processor is chosen.
- **rate_limit_buckets**: key (hashed), window_start, count. This is Postgres-backed, so no extra service is needed.
- **email_log**: what was sent, the provider status, and **never** letter content.

**RLS model**: owners get full CRUD on their own rows (`owner_id = auth.uid()`); child tables are checked through their letter's owner. `templates` are readable by everyone, and only rows with `is_active` are visible. **The anon role has no policies on letters or children at all.** Recipient access goes only through server code using the service role, looked up by token hash, and returns a minimal DTO that is filtered by the access rules.

### 3.4 Data flow: recipient access (`/letter/[token]`)

```
request ─► server component
  1. token format check (length/charset) ─► else generic "not found"
  2. SHA-256(token) ─► letters.public_token_hash (service role, server-only module)
  3. status revoked / archived / deleted ─► "This letter is no longer available"
  4. expires_at < now ─► "expired"
  5. now < scheduled_at ─► envelope + countdown DTO only (no words, no media)
  6. lock ≠ none and no valid unlock cookie ─► C1 lock screen
       POST /api/letters/[token]/unlock ─► rate-limited ─► argon2 verify
       ─► HttpOnly, Secure, SameSite=Lax, path-scoped, HMAC-signed cookie (short TTL)
  7. render ceremony with a sanitised letter DTO; media as signed URLs (≈10 min),
     requested lazily per stage, never all preloaded
  8. record view (device category only) + events (if the sender allows)
```

---

## 4. Key technical decisions

1. **Tokens.** Tokens are 32 random bytes (`crypto.randomBytes`) encoded as base64url, giving 256 bits. Only the **SHA-256 hash** is used for lookup. The dashboard must still show "Copy link" later (D2, B10), and a hash cannot be reversed. So the raw token is also stored **encrypted with AES-256-GCM** under a server-only `TOKEN_ENCRYPTION_KEY`. A database leak alone therefore exposes no usable links. Revoking clears both columns; "Regenerate link" issues a new token.
2. **Passwords and secret answers** are hashed with Argon2id. Plaintext is never stored and is never logged.
3. **Unlock state** is a signed, path-scoped HttpOnly cookie. Content is never sent to the client before the server checks pass, so hiding UI is never the protection.
4. **Rich text is safe by construction.** The letter body is a whitelisted JSON document validated by Zod and rendered by React components. `dangerouslySetInnerHTML` is never used. This removes the XSS surface instead of sanitising HTML.
5. **Uploads** use Supabase **signed upload URLs**, which avoids Vercel's 4.5MB body limit. The server validates the declared type and size before signing. After upload it re-checks the object's size and **magic bytes** and marks the row `ready`; otherwise it deletes the object. Photos are resized client-side to ≤2560px WebP before upload. Media lives in a **private bucket** and is served by short-lived signed URLs.
6. **HEIC** (shown in B4) cannot be decoded by most browsers or by stock `sharp`. It is converted client-side with a lazily loaded `heic2any` WASM module. If conversion fails, the B4 error state appears, as designed.
7. **Scheduled reveal is enforced at read time**, so no cron is needed for access. Cron is used only for *notifications* at the reveal moment: Supabase `pg_cron` + `pg_net` calls a secret-protected route. Vercel Hobby cron runs only daily, which is too coarse.
8. **Autosave** uses a debounce of about 1.2s and a version column for optimistic concurrency. A `localStorage` shadow copy restores unsaved text after a refresh or crash. Save state is announced through a live region ("Saved · just now").
9. **Animation budget.** Animations use CSS transforms and opacity only, with SVG for the envelope and seal (ported 1:1 from the design's SVG). `motion` loads only on ceremony routes. Every ceremony stage is skippable, and reduced motion follows E3's alternative table exactly.

---

## 5. Implementation plan and checklist

| Phase | Deliverables | Exit checks |
|---|---|---|
| **0 · Audit** ✅ | This document | Your approval |
| **1 · Foundation** | `git init`, Next.js + TS strict + Tailwind v4 tokens, fonts via `next/font`, grain texture, `env.ts` (Zod), Supabase clients (server/browser/admin with `server-only`), folder structure, ESLint + Prettier, Vitest + Playwright setup, i18n scaffold, base UI primitives (Button, Field, Switch, Segmented, Chip, Swatch, Dialog, Toast, StatusBadge, EmptyState), **Envelope** and **WaxSeal** components, SiteNav and SiteFooter | typecheck, lint, unit tests, build |
| **2 · Marketing** | A1–A6 pages, 404, legal shells, A7 UI (not yet wired) | Visual comparison with the reference at 5 widths, Lighthouse a11y ≥ 95 |
| **3 · Auth + DB** | Migrations (all tables, indexes, RLS, storage policies), seed templates and plans, Supabase Auth (password + magic link + recovery + verify), profile trigger, protected-route middleware, authorization helpers, entitlement service | RLS tests (user A cannot read or write user B's rows), integration tests for registration |
| **4 · Studio** | B1–B10, StudioRail, LivePreview, autosave, uploads with progress, reorder and captions, voice recording and upload, video, theming, lock and schedule, review, publish (token, QR, share sheet, print card) | Integration tests for drafts, media metadata and publishing; E2E create → publish |
| **5 · Recipient** | Server gate, all denial states, C1–C10 ceremony, skip and "read without ceremony", reduced motion, "Aa" sizing, lazy media, events, reactions, recipient notification email | Unit tests for access rules; E2E open → seal → unfold → react; tests for wrong password and scheduled/expired/revoked links |
| **6 · Dashboard** | D1–D8: lists with pagination and filters, duplicate, preview, copy link, QR download, revoke, regenerate, delete with confirmation, archive, analytics timeline, account and privacy settings, data export, account deletion | E2E revoke; RLS checks on every action |
| **7 · Hardening** | Full test run, responsive sweep at 375/390/768/1024/1440, security review (headers/CSP, rate limits, log redaction), performance pass (bundle sizes, LCP) | All green; findings logged in `PROGRESS.md` |
| **8 · Deployment** | README and docs/*, Vercel and Supabase setup guide, cron, auth redirect URLs, domain, production checklist | Dry run against a staging Supabase project |

## 6. External services: what is needed and when

| Service | Needed by | Without it |
|---|---|---|
| Supabase (local via Docker for development) | Phase 3 | Phase 1 and 2 run fine |
| Supabase cloud project | Phase 8 (or earlier if you prefer cloud development) | — |
| Resend API key + verified domain | Phase 3 (emails) | Dev fallback logs the email and reports it as **not sent** |
| SMS provider (e.g. Eskiz, Twilio) | Only if SMS delivery is in the MVP | SMS option hidden |
| Google / Apple OAuth credentials | Optional | Buttons hidden |
| Domain for the app (`NEXT_PUBLIC_APP_URL`) | Phase 8 | `localhost` |
