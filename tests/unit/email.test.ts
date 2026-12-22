// @vitest-environment node
import { randomBytes } from 'node:crypto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  buildAuthEmails,
  confirmUrl,
  handleEmailHook,
  nextFromRedirect,
  type EmailHookPayload,
} from '@/features/auth/server/email-hook';
import { AUTH_EMAIL_KINDS, renderAuthEmail } from '@/lib/email/auth-emails';
import { escapeHtml, renderEmail } from '@/lib/email/layout';
import { createDevEmailProvider, createResendProvider } from '@/lib/email/providers';
import type { EmailMessage, SendResult } from '@/lib/notifications/types';
import { signWebhook } from '@/lib/security/webhooks';

const APP = 'https://maktora.example';

describe('email layout', () => {
  const base = {
    locale: 'uz' as const,
    preheader: 'p',
    heading: 'Salom',
    paragraphs: ['Matn'],
    footer: 'f',
    tagline: 't',
  };

  it('escapes every value it prints', () => {
    const { html } = renderEmail({
      ...base,
      heading: '<script>alert(1)</script>',
      paragraphs: ['"quoted" & <b>bold</b>'],
    });
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&quot;quoted&quot; &amp; &lt;b&gt;');
    expect(escapeHtml(`'`)).toBe('&#39;');
  });

  it('allows only https links (or http on localhost)', () => {
    const action = { label: 'Go', fallbackLabel: 'Copy' };
    expect(() =>
      renderEmail({ ...base, action: { ...action, url: 'javascript:alert(1)' } }),
    ).toThrow();
    expect(() =>
      renderEmail({ ...base, action: { ...action, url: 'http://evil.example/x' } }),
    ).toThrow();
    expect(
      renderEmail({ ...base, action: { ...action, url: 'http://localhost:3000/x' } }).html,
    ).toContain('http://localhost:3000/x');
  });

  it('has a plain-text twin with the link', () => {
    const { text } = renderEmail({
      ...base,
      action: { label: 'Kirish', url: `${APP}/x`, fallbackLabel: 'Copy' },
    });
    expect(text).toContain('Salom');
    expect(text).toContain(`Kirish: ${APP}/x`);
  });
});

describe('account emails', () => {
  it.each(
    AUTH_EMAIL_KINDS.flatMap((kind) =>
      (['uz', 'en'] as const).map((locale) => [kind, locale] as const),
    ),
  )('%s in %s renders with a subject, heading and its link or code', (kind, locale) => {
    const email = renderAuthEmail({
      kind,
      locale,
      name: 'Leyla',
      url: `${APP}/api/auth/confirm?token_hash=abc`,
      code: '123456',
      newEmail: 'new@example.com',
    });
    expect(email.subject).toContain('Maktora');
    expect(email.html).toContain(`lang="${locale}"`);
    expect(email.text).toContain('Leyla');
    if (kind === 'reauthentication') expect(email.text).toContain('123456');
    else expect(email.text).toContain('token_hash=abc');
    if (kind === 'emailChange' || kind === 'emailAdd')
      expect(email.text).toContain('new@example.com');
  });

  it('greets in the account’s language and escapes the name', () => {
    const uz = renderAuthEmail({
      kind: 'signup',
      locale: 'uz',
      name: '<b>Amir</b>',
      url: `${APP}/x`,
    });
    expect(uz.text).toContain('Assalomu alaykum, <b>Amir</b>.');
    expect(uz.html).toContain('Assalomu alaykum, &lt;b&gt;Amir&lt;/b&gt;.');
    expect(renderAuthEmail({ kind: 'signup', locale: 'en', url: `${APP}/x` }).text).toMatch(
      /^Confirm your email\.\n\nHello\./,
    );
  });
});

describe('email providers', () => {
  afterEach(() => vi.unstubAllGlobals());

  const message: EmailMessage = {
    to: 'leyla@example.com',
    subject: 'S',
    html: '<p>h</p>',
    text: 'private sign-in https://x',
    kind: 'auth.signup',
    idempotencyKey: 'msg_1',
  };

  it('the development fallback sends nothing and says so', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {});
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});

    expect(await createDevEmailProvider(false).send(message)).toEqual({
      status: 'not_sent',
      provider: 'dev',
      reason: 'not_configured',
    });
    expect(info.mock.calls[0]![0]).toContain('NOT SENT');

    // In production nothing about the message (address, link) is logged.
    await createDevEmailProvider(true).send(message);
    const logged = error.mock.calls.flat().join(' ');
    expect(logged).toContain('NOT SENT');
    expect(logged).not.toContain('leyla@example.com');
    expect(logged).not.toContain('private sign-in');
  });

  it('Resend: reports sent with its id, with the idempotency key', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ id: 're_1' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);
    const result = await createResendProvider('re_key', 'Maktora <a@b.c>').send(message);
    expect(result).toEqual({ status: 'sent', provider: 'resend', providerMessageId: 're_1' });
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init.headers['Idempotency-Key']).toBe('msg_1');
    expect(init.headers.Authorization).toBe('Bearer re_key');
    expect(JSON.parse(init.body)).toMatchObject({
      to: ['leyla@example.com'],
      from: 'Maktora <a@b.c>',
    });
  });

  it('Resend: reports failures honestly', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          new Response(JSON.stringify({ name: 'validation_error' }), { status: 422 }),
        ),
    );
    expect(await createResendProvider('k', 'f').send(message)).toEqual({
      status: 'failed',
      provider: 'resend',
      error: '422 validation_error',
    });
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('network')));
    expect((await createResendProvider('k', 'f').send(message)).status).toBe('failed');
  });
});

describe('Send Email Hook', () => {
  const secret = `v1,whsec_${randomBytes(32).toString('base64')}`;
  const key = Buffer.from(secret.slice('v1,whsec_'.length), 'base64');
  const now = 1_800_000_000_000;

  const payload = (
    overrides: Partial<EmailHookPayload['email_data']> = {},
    meta = {},
  ): EmailHookPayload => ({
    user: {
      id: 'u1',
      email: 'leyla@example.com',
      user_metadata: { locale: 'en', display_name: 'Leyla', ...meta },
    },
    email_data: {
      token: '123456',
      token_hash: 'th_1',
      redirect_to: `${APP}/api/auth/confirm?next=%2Fen%2Fcreate`,
      email_action_type: 'signup',
      site_url: APP,
      token_new: '',
      token_hash_new: '',
      ...overrides,
    },
  });

  function request(body: object, sign = true) {
    const raw = JSON.stringify(body);
    const timestamp = String(now / 1000);
    return {
      id: 'msg_1',
      timestamp,
      signature: sign ? `v1,${signWebhook(key, 'msg_1', timestamp, raw)}` : 'v1,bad',
      body: raw,
    };
  }

  function deps(result: SendResult['status'] = 'sent', isProduction = true) {
    const sent: EmailMessage[] = [];
    return {
      sent,
      deps: {
        secret,
        appUrl: APP,
        isProduction,
        now,
        send: async (m: EmailMessage): Promise<SendResult> => {
          sent.push(m);
          if (result === 'sent')
            return { status: 'sent', provider: 'resend', providerMessageId: 'x' };
          if (result === 'failed') return { status: 'failed', provider: 'resend', error: 'e' };
          return { status: 'not_sent', provider: 'dev', reason: 'not_configured' };
        },
      },
    };
  }

  it('sends the confirmation link in the account’s language, keeping the safe next path', async () => {
    const { sent, deps: d } = deps();
    const result = await handleEmailHook(request(payload()), d);
    expect(result.status).toBe(200);
    expect(sent).toHaveLength(1);
    expect(sent[0]!.to).toBe('leyla@example.com');
    expect(sent[0]!.subject).toBe('Confirm your email · Maktora');
    expect(sent[0]!.text).toContain(confirmUrl(APP, 'th_1', 'signup', '/en/create'));
    expect(sent[0]!.idempotencyKey).toBe('msg_1');
  });

  it('never writes to a Telegram account’s placeholder address', async () => {
    const { sent, deps: d } = deps();
    const body = payload({ email_action_type: 'email_change', token_hash_new: 'th_cur' });
    body.user.email = 'tg-42@telegram.maktora.invalid';
    body.user.new_email = 'leyla@example.com';
    const result = await handleEmailHook(request(body), d);
    expect(result.status).toBe(200);
    expect(sent.map((m) => m.to)).toEqual(['leyla@example.com']);
  });

  it('refuses unsigned or badly signed calls, and calls when no secret is set', async () => {
    expect((await handleEmailHook(request(payload(), false), deps().deps)).status).toBe(401);
    expect(
      (await handleEmailHook(request(payload()), { ...deps().deps, secret: null })).status,
    ).toBe(503);
  });

  it('never links anywhere but this app', async () => {
    expect(
      nextFromRedirect('https://evil.example/api/auth/confirm?next=%2Fx', APP, '/dashboard'),
    ).toBe('/dashboard');
    expect(
      nextFromRedirect(
        `${APP}/api/auth/confirm?next=https%3A%2F%2Fevil.example`,
        APP,
        '/dashboard',
      ),
    ).toBe('/dashboard');
    expect(nextFromRedirect('not a url', APP, '/dashboard')).toBe('/dashboard');
  });

  it('sends password resets to the reset page by default', () => {
    const [email] = buildAuthEmails(
      payload({ email_action_type: 'recovery', redirect_to: '' }, { locale: 'uz' }),
      APP,
      'msg_1',
    );
    expect(email!.subject).toBe('Parolni yangilash · Maktora');
    expect(email!.text).toContain(encodeURIComponent('/reset-password'));
  });

  it('sends both email-change confirmations to the right addresses', () => {
    const emails = buildAuthEmails(
      {
        ...payload({
          email_action_type: 'email_change',
          token_hash: 'to_new',
          token_hash_new: 'to_current',
        }),
        user: {
          id: 'u1',
          email: 'old@example.com',
          new_email: 'new@example.com',
          user_metadata: {},
        },
      },
      APP,
      'msg_1',
    );
    expect(emails.map((e) => e.to)).toEqual(['old@example.com', 'new@example.com']);
    expect(emails[0]!.text).toContain('token_hash=to_current');
    expect(emails[1]!.text).toContain('token_hash=to_new');
    expect(new Set(emails.map((e) => e.idempotencyKey)).size).toBe(2);
  });

  it('sends the re-authentication code without a link', () => {
    const [email] = buildAuthEmails(
      payload({ email_action_type: 'reauthentication' }),
      APP,
      'msg_1',
    );
    expect(email!.text).toContain('123456');
    expect(email!.text).not.toContain('token_hash');
  });

  it('rejects unknown email types and malformed payloads', async () => {
    expect(
      (await handleEmailHook(request(payload({ email_action_type: 'mystery' })), deps().deps))
        .status,
    ).toBe(400);
    expect((await handleEmailHook(request({ nope: true }), deps().deps)).status).toBe(400);
  });

  it('reports a failed send, and a missing provider in production', async () => {
    expect((await handleEmailHook(request(payload()), deps('failed').deps)).status).toBe(500);
    expect((await handleEmailHook(request(payload()), deps('not_sent', true).deps)).status).toBe(
      503,
    );
    // In development the dev provider printed the link, so sign-up can continue.
    expect((await handleEmailHook(request(payload()), deps('not_sent', false).deps)).status).toBe(
      200,
    );
  });
});
