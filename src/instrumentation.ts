/**
 * Runs once when a server instance starts (Next.js instrumentation).
 * Sets up the Telegram bot for this site in the background; see
 * src/features/auth/server/telegram-startup.ts.
 */
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  const { setUpTelegramBot } = await import('./features/auth/server/telegram-startup');
  // Not awaited: the server must not wait on Telegram.
  void setUpTelegramBot();
}
