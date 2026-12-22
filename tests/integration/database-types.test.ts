// @vitest-environment node
/**
 * Keeps src/types/database.ts honest while it is hand-written: each list below
 * must name every key of its row type (checked by tsc) and must equal the
 * columns of the migrated table (checked here).
 */
import { beforeAll, expect, it } from 'vitest';
import type { PGlite } from '@electric-sql/pglite';
import type {
  AdminActionRow,
  Database,
  EmailLogRow,
  LetterChapterRow,
  LetterCreditRow,
  LetterEventRow,
  LetterLockAnswerRow,
  LetterMediaRow,
  LetterReactionRow,
  LetterSurpriseRow,
  LetterRow,
  LetterViewRow,
  ProfileRow,
  RateLimitBucketRow,
  RetiredLinkRow,
  TelegramAccountRow,
  TelegramLoginRow,
  SubscriptionRow,
  TemplateRow,
} from '@/types/database';
import { createTestDatabase } from '../support/database';

/** Accepts the list only if it names every key of `Row` (and nothing else). */
function columnsOf<Row>() {
  return <const C extends readonly (keyof Row & string)[]>(
    list: C & (Exclude<keyof Row, C[number]> extends never ? unknown : 'missing a column'),
  ) => list;
}

const COLUMNS = {
  admin_actions: columnsOf<AdminActionRow>()([
    'id',
    'admin_id',
    'action',
    'target_user',
    'target_letter',
    'detail',
    'created_at',
  ]),
  profiles: columnsOf<ProfileRow>()([
    'id',
    'display_name',
    'avatar_url',
    'locale',
    'timezone',
    'signature_style',
    'notify_on_open',
    'notify_on_reaction',
    'notify_product',
    'notify_before_reveal',
    'notify_channel',
    'analytics_level',
    'retention_policy',
    'hide_names_in_preview',
    'created_at',
    'updated_at',
  ]),
  templates: columnsOf<TemplateRow>()([
    'id',
    'slug',
    'name',
    'description',
    'preview_image',
    'theme_config',
    'tier',
    'occasions',
    'opening_style',
    'is_active',
    'featured',
    'sort_order',
    'created_at',
  ]),
  letters: columnsOf<LetterRow>()([
    'id',
    'owner_id',
    'status',
    'current_step',
    'occasion',
    'occasion_custom',
    'recipient_name',
    'recipient_email',
    'delivery_channel',
    'title',
    'signature',
    'sender_display_name',
    'font_style',
    'template_id',
    'theme_overrides',
    'lock_type',
    'password_hash',
    'lock_question',
    'lock_hint',
    'public_token_hash',
    'token_ciphertext',
    'scheduled_at',
    'reveal_timezone',
    'expiry_policy',
    'expires_at',
    'first_opened_at',
    'notify_on_open',
    'published_at',
    'revoked_at',
    'archived_at',
    'version',
    'created_at',
    'updated_at',
    'delivered_at',
    'delivery_attempts',
    'reveal_notified_at',
    'reminder_sent_at',
    'closed_by_admin_at',
  ]),
  letter_chapters: columnsOf<LetterChapterRow>()([
    'id',
    'letter_id',
    'title',
    'content',
    'sort_order',
    'created_at',
    'updated_at',
  ]),
  letter_lock_answers: columnsOf<LetterLockAnswerRow>()([
    'id',
    'letter_id',
    'answer_hash',
    'created_at',
  ]),
  letter_media: columnsOf<LetterMediaRow>()([
    'id',
    'letter_id',
    'owner_id',
    'media_type',
    'storage_path',
    'original_filename',
    'mime_type',
    'file_size',
    'width',
    'height',
    'duration_seconds',
    'caption',
    'transcript',
    'status',
    'sort_order',
    'created_at',
    'updated_at',
  ]),
  letter_views: columnsOf<LetterViewRow>()(['id', 'letter_id', 'opened_at', 'created_at']),
  letter_events: columnsOf<LetterEventRow>()([
    'id',
    'letter_id',
    'view_id',
    'type',
    'value',
    'created_at',
  ]),
  letter_reactions: columnsOf<LetterReactionRow>()([
    'id',
    'letter_id',
    'reaction_type',
    'message',
    'created_at',
  ]),
  letter_surprises: columnsOf<LetterSurpriseRow>()([
    'id',
    'letter_id',
    'kind',
    'content',
    'reveal',
    'reveal_at',
    'countdown_to',
    'confirm_first',
    'created_at',
    'updated_at',
  ]),
  subscriptions: columnsOf<SubscriptionRow>()([
    'id',
    'user_id',
    'plan_id',
    'status',
    'current_period_end',
    'provider',
    'provider_ref',
    'created_at',
    'updated_at',
  ]),
  letter_credits: columnsOf<LetterCreditRow>()([
    'id',
    'user_id',
    'source',
    'letter_id',
    'consumed_at',
    'created_at',
  ]),
  rate_limit_buckets: columnsOf<RateLimitBucketRow>()(['key', 'window_start', 'count']),
  retired_links: columnsOf<RetiredLinkRow>()(['token_hash', 'retired_at']),
  telegram_accounts: columnsOf<TelegramAccountRow>()([
    'user_id',
    'telegram_id',
    'display_name',
    'messages_allowed',
    'linked_at',
    'updated_at',
  ]),
  telegram_logins: columnsOf<TelegramLoginRow>()([
    'id',
    'browser_hash',
    'start_token',
    'phone_hash',
    'intent',
    'user_id',
    'next_path',
    'locale',
    'telegram_id',
    'display_name',
    'code_hash',
    'code_expires_at',
    'codes_sent',
    'attempts',
    'used_at',
    'created_at',
    'expires_at',
  ]),
  email_log: columnsOf<EmailLogRow>()([
    'id',
    'kind',
    'to_hash',
    'provider',
    'status',
    'provider_message_id',
    'error',
    'created_at',
    'channel',
  ]),
} satisfies Record<keyof Database['public']['Tables'], readonly string[]>;

let db: PGlite;
beforeAll(async () => {
  db = await createTestDatabase();
}, 60_000);

it('types name exactly the tables in the schema', async () => {
  const { rows } = await db.query<{ table_name: string }>(
    `select table_name from information_schema.tables
     where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name`,
  );
  expect(rows.map((r) => r.table_name)).toEqual(Object.keys(COLUMNS).sort());
});

it.each(Object.entries(COLUMNS))('types for %s match its columns', async (table, columns) => {
  const { rows } = await db.query<{ column_name: string }>(
    `select column_name from information_schema.columns
     where table_schema = 'public' and table_name = $1`,
    [table],
  );
  expect(rows.map((r) => r.column_name).sort()).toEqual([...columns].sort());
});
