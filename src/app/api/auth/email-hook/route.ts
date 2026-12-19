import { NextResponse } from 'next/server';
import { handleEmailHook } from '@/features/auth/server/email-hook';
import { sendEmail } from '@/features/notifications/server/send-email';
import { getEmailHookSecret, getPublicEnv } from '@/lib/env';

/** Supabase Auth → Send Email Hook. See features/auth/server/email-hook.ts. */
export async function POST(request: Request) {
  const result = await handleEmailHook(
    {
      id: request.headers.get('webhook-id'),
      timestamp: request.headers.get('webhook-timestamp'),
      signature: request.headers.get('webhook-signature'),
      body: await request.text(),
    },
    {
      secret: getEmailHookSecret(),
      appUrl: getPublicEnv().NEXT_PUBLIC_APP_URL,
      isProduction: process.env.NODE_ENV === 'production',
      send: sendEmail,
    },
  );
  return NextResponse.json(result.body, { status: result.status });
}
