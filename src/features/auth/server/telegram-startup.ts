import 'server-only';

import { getPublicEnv, getTelegramBotConfig, isSupabaseConfigured } from '@/lib/env';
import { ensureBotSetup } from '@/lib/telegram/bot';
import { webhookSecret } from '../telegram-login';

/**
 * Points the Maktora bot at this site when a server starts (src/instrumentation.ts):
 * the webhook and the menu button that opens the Mini App. Nothing to do by
 * hand in BotFather. Only with a configured bot and an https address; never
 * throws, and never delays the server (the caller does not wait).
 */
export async function setUpTelegramBot(): Promise<boolean> {
  try {
    const config = getTelegramBotConfig();
    if (!config || !isSupabaseConfigured()) return false;
    const appUrl = getPublicEnv().NEXT_PUBLIC_APP_URL;
    if (!appUrl.startsWith('https://')) return false;
    return await ensureBotSetup(config.token, appUrl, webhookSecret(config.token));
  } catch {
    return false;
  }
}
