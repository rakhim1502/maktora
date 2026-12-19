'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { OptionRows, TextField } from '@/components/ui';
import { LETTER_OCCASIONS, type LetterOccasion } from '@/features/letters/occasions';
import { OCCASION_CUSTOM_MAX } from '@/features/letters/schemas';
import { useStudioNav } from '../studio-chrome';
import { StepBody, StepFooter } from '../step-layout';
import { useStudio } from '../studio-provider';

/** The occasion picker shared by S01 before and after the draft exists. */
export function OccasionChoices({
  occasion,
  custom,
  onPick,
  onCustom,
  disabled,
}: {
  occasion: LetterOccasion | null;
  custom: string;
  onPick: (occasion: Exclude<LetterOccasion, 'custom'>) => void;
  onCustom: (text: string) => void;
  disabled?: boolean;
}) {
  const t = useTranslations('studio.occasion');
  const tOccasion = useTranslations('occasions');
  return (
    <>
      <OptionRows
        name="occasion"
        legend={t('legend')}
        hideLegend
        value={occasion && occasion !== 'custom' ? occasion : null}
        onValueChange={onPick}
        options={LETTER_OCCASIONS.map((o) => ({
          value: o,
          label: tOccasion(o),
          hint: t(`hints.${o}`),
          disabled,
        }))}
        className="grid max-w-[760px] grid-cols-[repeat(auto-fit,minmax(min(250px,100%),1fr))] gap-x-8"
      />
      <TextField
        label={t('customLabel')}
        placeholder={t('customPlaceholder')}
        value={custom}
        maxLength={OCCASION_CUSTOM_MAX}
        onChange={(e) => onCustom(e.target.value)}
        disabled={disabled}
        containerClassName="max-w-[480px]"
        className="min-h-[52px]"
      />
    </>
  );
}

/** S01 · Munosabat, for a saved draft. */
export function OccasionStep() {
  const t = useTranslations('studio');
  const { draft, edit, readOnly } = useStudio();
  const nav = useStudioNav();
  const [custom, setCustom] = useState(draft.occasionCustom ?? '');

  return (
    <StepBody
      title={t('occasion.title')}
      intro={t('occasion.intro')}
      footer={
        <StepFooter
          backHref={null}
          next={{ href: nav.hrefFor('recipient'), label: t('nav.next.occasion') }}
        />
      }
    >
      <OccasionChoices
        occasion={draft.occasion}
        custom={custom}
        disabled={readOnly}
        onPick={(occasion) => {
          setCustom('');
          edit({ occasion, occasionCustom: null });
        }}
        onCustom={(text) => {
          setCustom(text);
          const value = text.trim();
          edit(
            value
              ? { occasion: 'custom', occasionCustom: value }
              : { occasion: null, occasionCustom: null },
          );
        }}
      />
    </StepBody>
  );
}
