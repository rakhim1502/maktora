'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { TextField } from '@/components/ui';
import { cn } from '@/lib/utils/cn';
import {
  RECIPIENT_NAME_MAX,
  SENDER_NAME_MAX,
  recipientEmailSchema,
} from '@/features/letters/schemas';
import { useStudioNav } from '../studio-chrome';
import { StepBody, StepFooter } from '../step-layout';
import { useStudio } from '../studio-provider';

/**
 * S02 · Kim uchun? Name, sign-off name, and how the letter reaches them. The
 * design's SMS option is left out: SMS delivery is not in this version.
 */
export function RecipientStep() {
  const t = useTranslations('studio');
  const { draft, author, edit, readOnly } = useStudio();
  const nav = useStudioNav();
  const [emailTouched, setEmailTouched] = useState(false);
  const email = draft.recipientEmail ?? '';
  const emailInvalid = email.trim() !== '' && !recipientEmailSchema.safeParse(email.trim()).success;

  return (
    <StepBody
      title={t('recipient.title')}
      intro={t('recipient.intro')}
      className="gap-[26px] tablet:pt-12"
      footer={
        <StepFooter
          backHref={nav.hrefFor('occasion')}
          next={{ href: nav.hrefFor('letter'), label: t('nav.next.recipient') }}
        />
      }
    >
      <div className="grid max-w-[680px] grid-cols-[repeat(auto-fit,minmax(min(240px,100%),1fr))] gap-x-6 gap-y-5">
        <TextField
          label={t('recipient.nameLabel')}
          help={t('recipient.nameHint')}
          value={draft.recipientName ?? ''}
          maxLength={RECIPIENT_NAME_MAX}
          autoComplete="off"
          disabled={readOnly}
          onChange={(e) => edit({ recipientName: e.target.value || null })}
          className="min-h-[52px]"
        />
        <TextField
          label={t('recipient.senderLabel')}
          help={t('recipient.senderHint')}
          value={draft.senderName ?? ''}
          placeholder={author.displayName ?? undefined}
          maxLength={SENDER_NAME_MAX}
          autoComplete="name"
          disabled={readOnly}
          onChange={(e) => edit({ senderName: e.target.value || null })}
          className="min-h-[52px]"
        />
      </div>
      <fieldset className="m-0 flex max-w-[680px] min-w-0 flex-col gap-2.5 border-0 p-0">
        <legend className="mb-2.5 text-[13px] font-medium">{t('recipient.wayLegend')}</legend>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-2.5">
          {(['link', 'email'] as const).map((way) => (
            <label
              key={way}
              className={cn(
                'flex min-h-[76px] cursor-pointer items-start gap-3 rounded-xs border border-ink/20 p-3.5',
                'has-checked:border-burgundy has-checked:bg-paper has-checked:shadow-[inset_0_0_0_1px_var(--color-burgundy)]',
                'has-focus-visible:outline-2 has-focus-visible:outline-offset-3 has-focus-visible:outline-burgundy',
                'has-disabled:cursor-not-allowed has-disabled:opacity-60',
              )}
            >
              <input
                type="radio"
                name="delivery"
                value={way}
                checked={draft.deliveryChannel === way}
                disabled={readOnly}
                onChange={() => edit({ deliveryChannel: way })}
                className="mt-0.5 size-[18px] shrink-0 accent-burgundy"
              />
              <span className="flex flex-col gap-[3px]">
                <span className="text-[15px] font-medium">{t(`recipient.ways.${way}.label`)}</span>
                <span className="text-[12px] leading-[1.4] text-ink-muted">
                  {t(`recipient.ways.${way}.hint`)}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      {draft.deliveryChannel === 'email' ? (
        <TextField
          type="email"
          label={t('recipient.emailLabel')}
          placeholder={t('recipient.emailPlaceholder')}
          value={email}
          autoComplete="off"
          inputMode="email"
          disabled={readOnly}
          onChange={(e) => edit({ recipientEmail: e.target.value || null })}
          onBlur={() => setEmailTouched(true)}
          error={emailTouched && emailInvalid ? t('recipient.emailInvalid') : undefined}
          containerClassName="max-w-[330px]"
          className="min-h-[52px]"
        />
      ) : null}
    </StepBody>
  );
}
