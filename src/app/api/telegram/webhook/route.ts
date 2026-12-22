import { NextResponse, type NextRequest } from 'next/server';
import { handleBotUpdate, type BotUpdate } from '@/features/auth/server/telegram-bot';
import { phoneKey, webhookSecret } from '@/features/auth/telegram-login';
import { getPublicEnv, getTelegramBotConfig, isSupabaseConfigured } from '@/lib/env';
import { safeEqual } from '@/lib/security/hash';
import { createAdminClient } from '@/lib/supabase/admin';
import { sendBotMessage } from '@/lib/telegram/bot';

/**
 * Telegram posts the Maktora bot's messages here (set up by ensureWebhook).
 * Only calls carrying our secret header are read. The answer is always 200
 * once authenticated, so Telegram does not resend a message the bot already
 * answered or could not use.
 */
export const dynamic = 'force-dynamic';

const MAX_BODY = 64 * 1024;

export async function POST(request: NextRequest) {
  const config = getTelegramBotConfig();
  if (!config || !isSupabaseConfigured()) return new NextResponse(null, { status: 404 });
  const header = request.headers.get('x-telegram-bot-api-secret-token') ?? '';
  if (!safeEqual(header, webhookSecret(config.token))) {
    return new NextResponse(null, { status: 401 });
  }

  const body = await request.text();
  if (body.length > MAX_BODY) return NextResponse.json({ ok: true });
  let update: BotUpdate;
  try {
    update = JSON.parse(body) as BotUpdate;
  } catch {
    return NextResponse.json({ ok: true });
  }

  try {
    await handleBotUpdate(update, {
      admin: createAdminClient(),
      reply: (chatId, html, markup) => sendBotMessage(config.token, chatId, html, markup),
      phoneKey: phoneKey(),
      siteName: new URL(getPublicEnv().NEXT_PUBLIC_APP_URL).host,
      appUrl: getPublicEnv().NEXT_PUBLIC_APP_URL,
    });
  } catch {
    // Nothing about the message is logged; the person can simply try again.
  }
  return NextResponse.json({ ok: true });
}
