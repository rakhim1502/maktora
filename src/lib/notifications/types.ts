/**
 * Notification channels.
 *
 * Every outbound message goes through a provider for its channel. Email is the
 * only channel in the MVP; SMS (e.g. Eskiz for Uzbek numbers) is planned, and
 * adding it means writing one `NotificationProvider<'sms'>` and registering it.
 * Nothing else changes: callers already handle `not_sent` and `failed`.
 */
export type NotificationChannel = 'email' | 'sms';

export interface EmailMessage {
  to: string;
  subject: string;
  html: string;
  text: string;
  /** Short machine label for logs, e.g. "auth.signup". Never message content. */
  kind: string;
  /** Lets the provider drop duplicates when a webhook is retried. */
  idempotencyKey?: string;
}

export interface SmsMessage {
  /** E.164, e.g. +998901234567. */
  to: string;
  text: string;
  kind: string;
}

export type MessageFor<C extends NotificationChannel> = C extends 'email'
  ? EmailMessage
  : SmsMessage;

/**
 * The honest outcome of a send. `not_sent` means no provider is configured:
 * the message went nowhere and callers must not tell anyone it was delivered.
 */
export type SendResult =
  | { status: 'sent'; provider: string; providerMessageId: string | null }
  | { status: 'not_sent'; provider: string; reason: 'not_configured' }
  | { status: 'failed'; provider: string; error: string };

export interface NotificationProvider<C extends NotificationChannel> {
  readonly channel: C;
  readonly name: string;
  send(message: MessageFor<C>): Promise<SendResult>;
}
