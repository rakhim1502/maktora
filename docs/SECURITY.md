# Security

How Maktora protects accounts, letters and media. The database rules are
detailed in [DATABASE.md](DATABASE.md#access-control).

Status markers: **live** means implemented and tested. **Phase n** means it is
designed here and arrives with that phase.

## Principles

- The browser is never trusted with authorization. Every protected action is
  checked on the server, and the database checks it again (RLS). Hiding a
  button is never the protection.
- The least data that does the job: no recipient accounts, no device, IP or
  location data on letter views, hashed or pseudonymised identifiers in logs.
- Failures are explained to the user without detail an attacker could use, and
  the app never claims an email was sent when it was not.

## Secrets (live)

- All credentials come from environment variables. `.env.local` is git-ignored;
  `.env.example` holds empty placeholders only.
- `SUPABASE_SERVICE_ROLE_KEY` bypasses RLS. Its client lives in
  `src/lib/supabase/admin.ts`, which throws if it is evaluated in a browser. An
  ESLint rule allows importing it only from `src/features/**/server/**` and
  `src/app/api/**`.
- Development and production use separate Supabase projects; production keys
  exist only in Vercel.
- `pnpm check:supabase` never prints a key.

## Authentication (live, not yet tried on a real project)

Supabase Auth with email and password, email sign-in links, password recovery
and optional Google or Apple sign-in.

- **Passwords:** at least 10 characters and at most 72 bytes (bcrypt's limit),
  checked by Zod on the server. Supabase stores them with bcrypt.
- **Verification:** "Confirm email" stays on, so an account works only after
  its address is verified.
- **No account enumeration:** a sign-in-link request answers "sent" whether or
  not the address has an account. Registering an existing address does not
  reveal it either: Supabase answers as if it had registered.
- **Email links** land on `/api/auth/confirm`, which verifies the token on the
  server and sets the session cookie. Failures go to the sign-in page with a
  generic "this link has expired or was already used". Tokens, codes and reasons
  are never logged or echoed.
- **Redirects** after sign-in or from a link go only to paths on this site.
  `safeNextPath` rejects absolute URLs, `//host`, backslashes, control
  characters and anything that would change the origin.
- **Sessions** are Supabase's HTTP-only cookies, refreshed by the proxy.
  `getCurrentUser()` verifies the JWT (`getClaims`) rather than trusting the
  cookie.
- **Protected pages** (`/dashboard`, `/create`, `/letters`, `/settings`): the
  proxy sends visitors without a session cookie to sign-in. That is only a
  shortcut; each page verifies the user itself with `requireUser()`.

### Telegram sign-in

"Telegram orqali kirish": the phone number on the site, a code from the
Maktora bot, the code on the site.

- **Step 1** (`startTelegramLoginAction`): the number is normalised to digits
  and kept only as an HMAC (key derived from `TOKEN_ENCRYPTION_KEY` for this
  purpose). A request row (`telegram_logins`, server only, 15 minutes) holds
  that hash, a random t.me start token and the SHA-256 of a 32-byte secret;
  the secret itself goes to the browser in an HTTP-only, SameSite=Lax cookie.
  Rate limits: per address and per number.
- **The bot** (`/api/telegram/webhook`): only calls with Telegram's secret
  header (derived from the bot token, constant-time comparison) are read; only
  private chats with people are answered. `/start <token>` binds the request to
  that Telegram user; a link already opened by someone else is refused. The
  person shares their contact through Telegram's own button: it must be their
  own (`contact.user_id` = sender) and its number must match the hash. Then the
  bot sends a 6-digit code (5 minutes; at most 3 per request), stored only as
  SHA-256 bound to the request.
- **Step 2** (`verifyTelegramCodeAction`): the code works only with the
  cookie's secret (so only in the browser that typed the number), only once,
  and only within 5 tries per request (each counted before comparing) and a
  per-address limit.
- The webhook registers itself on the first sign-in (`setWebhook` with the
  secret), only for an https address.
- **The Mini App** (`/tg`, `signInWithMiniAppAction`): Telegram puts signed
  launch data in the page's URL fragment (never sent to servers or logs). The
  page reads it once, removes it from the address, and sends it to the server,
  which checks it as Telegram documents: every field but `hash`, sorted
  `key=value` lines, HMAC-SHA256 keyed with HMAC-SHA256("WebAppData", bot
  token), constant-time comparison; repeated fields are refused, and the data
  must be under 24 hours old. Then the account for that Telegram id is signed
  in (or made), as below. `next` is a safe local path only. No Telegram script
  is loaded; the page talks to Telegram through its event channels.
- **Framing:** every page forbids framing (`frame-ancestors 'none'`,
  `X-Frame-Options: DENY`) except `/tg`, which Telegram Web
  (`https://web.telegram.org`) may frame. Sign-in cookies are SameSite=Lax, so
  they are not sent in that foreign frame: `/tg` only explains this there and
  links to the site.
- **The session:** the account is found by its Telegram id
  (`telegram_accounts`, unique) or created with a placeholder address
  `tg-<id>@telegram.maktora.invalid` (the reserved `.invalid` domain, so it
  can never be delivered). The server then makes a one-time sign-in token with
  the service role and verifies it at once, which sets the normal Supabase
  session cookie. No email is sent; the token never leaves the server. Two-step
  sign-in still applies: an account with an authenticator goes on to
  `/login/verify`.
- **Linking** (Settings → Account, the same two steps) happens only when the
  user signed in at step 2 is the one who started it, and never takes a
  Telegram id that belongs to another account.
- **Unlinking** is refused while the account has no real email, so it can
  always be signed into.
- **Adding an email** to a Telegram account: Supabase's own email change would
  also write to the placeholder, so Maktora sends one link to the new address,
  signed with HMAC (key derived from `TOKEN_ENCRYPTION_KEY` for this purpose
  only), valid 24 hours. It sets the address, confirmed, only if the account
  still has its placeholder.
- **What is stored:** the Telegram id and name. The phone number is compared
  as a keyed hash and deleted with the request; no username or photo. The
  email hook skips placeholder addresses.
- **The bot** writes only to people who linked Telegram, only about their own
  letters (or a test they ask for). If Telegram says the bot is blocked, it
  stops trying until the person signs in with Telegram or sends a test again,
  and the notification goes by email if there is a real address. Bot tokens
  and chat contents are never logged; the log keeps a hash of the chat id.

### Account emails

With the Send Email hook on, Supabase posts each account email to
`/api/auth/email-hook` and Maktora sends it, in the account's language, through
Resend.

- The request must carry a valid Standard Webhooks signature (HMAC-SHA256 over
  id, timestamp and body, constant-time comparison, timestamps within 5 minutes).
  Anything else is refused with 401.
- With no secret configured the endpoint answers 503 and does nothing.
- If the email provider is missing in production, the hook answers with an
  error so Supabase reports a failure. In development the email is printed to
  the server console, clearly marked as not sent.
- The email log stores a hash of the address, never the address itself.

## Rate limits (live)

Counted in Postgres (`rate_limit_hit`, service role only), so they hold across
serverless instances. Keys are HMAC pseudonyms of the IP or address.

| Action                         | Limit             |
| ------------------------------ | ----------------- |
| Sign-in attempts per IP        | 10 per 10 minutes |
| Sign-in links per address      | 3 per hour        |
| Registrations per IP           | 5 per hour        |
| Password-reset requests per IP | 5 per hour        |

Supabase Auth applies its own limits on top. Phase 5 adds limits on letter
unlock attempts per letter and per IP. If the limiter itself is unavailable,
these account limits let the request through, because Supabase's own limits
still apply.

## Public letter links (live)

- **Token:** 32 random bytes from the operating system's CSPRNG, as 43
  base64url characters (256 bits), so links cannot be guessed.
- **Lookup:** the database stores only the SHA-256 hash (`public_token_hash`).
  A database leak does not reveal working links.
- **Copying the link again:** the token is also stored encrypted with
  AES-256-GCM (`TOKEN_ENCRYPTION_KEY`, server only), bound to the letter's id.
  Owners can never read this column directly; the server decrypts it for them.
- **Access checks**, all on the server before any content is sent: the link
  exists; the letter is not revoked; it has not expired; its reveal time has
  passed; and it has been unlocked if it has a lock. Content from a letter that
  fails any check is never sent to the browser, not even hidden.
- **Sealing** (`publishLetterAction`) runs only after the server has checked,
  as the signed-in owner, that the draft is complete and within the plan. The
  link is created at that moment; the write is limited to the owner's own,
  still-unopened draft, so a race cannot seal someone else's letter or an
  already-opened one. Without `TOKEN_ENCRYPTION_KEY` sealing is refused rather
  than storing a link nobody could copy again.
- **Locks:** passwords and accepted answers are hashed with Argon2id (OWASP
  defaults: 19 MiB, 2 passes) in `lock-actions.ts`. Users cannot write the lock
  columns at all (column grants); the server writes them after proving
  ownership as the user. The studio can replace a secret but never read it
  back.
- **Unlocking** (`unlockLetterAction`): the attempt is checked on the server
  against the Argon2id hashes; the letter's words are not on the page until it
  is right. Tries are limited per letter (10 in 15 minutes) and per IP address
  (30 in 15 minutes), and the limiter fails closed. A right answer sets an
  `httpOnly`, `SameSite=Lax` cookie (`Secure` in production) signed with
  HMAC-SHA-256 (`UNLOCK_COOKIE_SECRET`), valid 12 hours, for that letter and
  that lock only: changing the password or question invalidates it. The
  cookie's name is a keyed pseudonym of the letter, so it does not reveal which
  letter it opens. Wrong tries are counted in a second signed cookie, which only
  decides when the sender's hint appears; a tampered count reads as zero.
  Without the secret a locked letter cannot be opened at all.
- **The recipient page** sends `Referrer-Policy: no-referrer`, `X-Robots-Tag:
noindex` and `Cache-Control: private, no-store`, and its link preview (title,
  description, Open Graph) is the same neutral text for every letter: no names,
  words or dates.
- **Every recipient action** (open, events, reply, media links) takes the token
  in the request body, never a URL, and re-applies every access rule; a letter
  that is revoked, expired, not yet due or still locked answers nothing. A
  surprise set to open at a later time stays on the server until then.
- **What is recorded:** an opening keeps only its time (no device, IP or
  location). Events inside the letter are kept only when the sender chose full
  analytics; with analytics off, only the first opening is noted on the letter
  (needed for "opened" and "after first open" expiry). The sender's own visits,
  while signed in, record nothing, and the sender cannot reply to their own
  letter. Replies are limited to 5 an hour per letter; the sender's email names
  the reaction only, and the written reply is read in the archive.
- **Revoking** removes the link hash, so the old link stops working at once.
  The hash alone moves to `retired_links` (by a database trigger, also on a new
  link, deleting a letter or an account, and retention), so the old link says
  "this letter no longer exists" and shows nothing else. The table holds no
  letter, owner or recipient, and only the server can read it.
- Tokens are never written to logs.
- **Scheduled jobs** (`/api/cron/deliver`, `/api/cron/housekeeping`): refuse every call without
  `Authorization: Bearer <CRON_SECRET>` (compared in constant time), and every
  call when no secret is set. It decrypts a link only to email it, and claims
  each "your letter is open" notification in the database before sending, so
  overlapping runs cannot send it twice. Letter access never depends on this
  job: the letter page checks the reveal time itself.

## Dashboard (live since Phase 6)

- Every action (copy link, QR, revoke, new link, put away, delete, duplicate)
  first loads the letter **as the user**, so Row Level Security decides
  whether it is theirs; someone else's letter is simply "not found". Only then
  does code that needs server powers run as the service role, and every such
  write is also filtered by `owner_id`.
- A link is shown only after decrypting it on the server for its owner, and
  revoking erases both its hash and its ciphertext. A new link replaces the
  old one, which stops working at once.
- Deleting a letter or the account removes storage files only under
  `<owner>/<letter>/`; deleting the account needs the typed confirmation
  ("xatlarimni o‘chir" / "delete my letters") and is rate-limited.
- The data export (`/api/account/export`) reads as the user, is rate-limited
  (5 an hour), is never cached, and links files with 24-hour signed URLs.
- Opened letters are deleted on schedule when the sender chose a retention
  period; the link then shows "not found".

## Two-step sign-in (live since Phase 6)

- Authenticator-app codes (TOTP, Supabase Auth MFA). Setting up shows the
  secret once; turning it off needs a current code.
- **Enforced by the database, not only by the screens.** A restrictive RLS
  policy on every user table (and on the media bucket) calls
  `private.mfa_satisfied()`: a session passes if it is `aal2`, or if the
  account has no verified factor. A password-only session for an account with
  two-step on therefore reads and writes nothing. The function lives in the
  `private` schema, which the Data API does not expose.
- After the password, such an account is sent to `/login/verify`; code
  attempts are rate-limited (10 per 10 minutes).

## Admin panel

- Who: accounts named in `ADMIN_ACCOUNTS`, by id or by their **confirmed**
  address as Supabase Auth has it now (not the session's copy). Empty means
  nobody. The session must have passed two-step sign-in. Anyone else gets
  "page not found"; the check runs on every page, read and action.
- What it shows: counts, dates, states, and each account's name and email.
  Never a letter's title, words, recipient, question, files or replies: the
  database functions do not return them.
- What it can do: block or unblock an account, give a letter or a plan, end a
  plan given there, close a letter's link and allow it again. Admins cannot be
  blocked from the panel. Each action is limited (120 an hour) and written to
  `admin_actions` first; if the log cannot be written, nothing changes.
- A reported link is looked up by the token's hash, through a Server Action, so
  the token never enters an address or an access log.
- Blocking stops signing in. A session that is already open lasts until its
  access token expires (an hour by default).

## Media (live since Phase 4)

- One private bucket. Files are uploaded with one-time signed URLs issued after
  ownership and plan checks. The bucket also limits size and MIME type.
- The upload path is chosen by the server (`<owner>/<letter>/<id>.<ext>`); the
  browser never names a storage path.
- The server reads each file's first bytes to confirm its real type before the
  media row is marked ready; a file that does not match is deleted. Original
  file names are cleaned before storage.
- Photos are re-encoded in the browser before upload (JPEG, longest edge 2,560
  px), which removes EXIF data such as GPS location and converts HEIC where the
  browser can read it.
- A new voice note or film replaces the old one only after the new file has
  passed these checks, so a failed re-recording never loses the old one.
- Recipients receive signed URLs valid for 30 minutes, created only for a
  letter that passed every access check, and only when the recipient reaches
  the photos or the voice (not with the page). A link that lapses while the
  recipient lingers is asked for again.

## Content

- Letter text is stored as a restricted document structure and rendered by
  React components. It is never inserted as HTML, so a letter cannot inject a
  script.
- All input is validated with Zod on the server. SQL goes through Supabase's
  parameterised API.
- Emails escape every value they include and accept only `https` links (or
  `http` on localhost).

## Headers and Content-Security-Policy (live since Phase 7)

Every response carries `X-Content-Type-Options: nosniff`, `X-Frame-Options:
DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, a closed
`Permissions-Policy` (the microphone only for this site, for voice notes) and
HSTS. Letter pages add `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex`
and `Cache-Control: private, no-store`.

The CSP is built per request in `src/proxy.ts` (`src/lib/security/csp.ts`) and
comes in two tiers:

- **Pages that show people's words or accounts** (`/letter/…`, `/create`,
  the desk, `/settings`, `/login/verify`, and the dev fixtures) are rendered on
  demand and get a fresh nonce with `'strict-dynamic'`: only scripts Next.js
  itself emitted with that nonce can run. A letter cannot run a script even if
  something slipped past the renderer.
- **Static marketing and sign-in pages** are prerendered, so a per-request nonce
  is impossible there; they allow `'self'` and inline scripts (Next.js's
  bootstrap). They show no user content.

Both tiers share the rest: everything else from `'self'`; images, media and
connections also from the project's Supabase origin (https only); forms may post
only to this site, Supabase and the Google and Apple sign-in pages; no plugins,
no frames in either direction, `base-uri 'self'`, and `upgrade-insecure-requests`
in production. The browser tests fail on any CSP violation on the main pages,
and check that the nonce changes per request and matches the page's scripts.

## Search engines

`/robots.txt` closes letter links, the studio, the desk, settings, the API and
the dev fixtures to crawlers (with and without `/en`), and letter pages also
send `X-Robots-Tag: noindex`. The sitemap lists public pages only.

## Deploying

`pnpm check:deploy` runs before every Vercel build and stops a production build
when a secret is missing, weak or reused, the address is not https, email is
not configured, a secret sits under a `NEXT_PUBLIC_` name (which would put it
in the browser), or dev routes are on. It names variables, never values.
Production keys live only in Vercel (marked Sensitive) and a password manager;
see DEPLOYMENT.md.

## Logs

- The app's own logs never include tokens, passwords, answers, letter text or
  email addresses (addresses are hashed). The development email fallback prints
  the email to the local console only; it never runs in production with Resend
  configured.
- **Hosting access logs are outside the app's control.** Vercel (or any host)
  records request paths, so `/letter/<token>` links appear in its request logs.
  Keep access to the Vercel project to the people who run it, and keep log
  retention at the plan's default or shorter. Revoking a link makes a logged
  token useless.

## Still to come

- Abuse reporting for public links. It needs a screen the design does not have
  yet, so it waits for an approved design.
- Payment webhooks: signature checks are already in place for the email hook
  and will be reused.
