'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button, InlineMessage } from '@/components/ui';
import { routes } from '@/config/routes';
import type { PlanLimits } from '@/config/plans';
import { blankDraft, type StudioAuthor } from '@/features/letters/model';
import type { LetterOccasion } from '@/features/letters/occasions';
import { createDraftAction } from '@/features/letters/server/actions';
import type { StudioErrorCode } from '@/features/letters/server/results';
import { Link, useRouter } from '@/i18n/navigation';
import { LivePreview } from './live-preview';
import { memoryPersistence } from './memory-persistence';
import { SaveStatus } from './save-status';
import { StepBody, StepFooter } from './step-layout';
import { OccasionChoices } from './steps/occasion-step';
import { StudioFrame } from './studio-frame';
import { StudioProvider, useStudio } from './studio-provider';

/**
 * S01 before the letter exists. Nothing is saved on arrival: the draft is
 * created by the sender's first choice, then the studio continues at its own
 * address (/create/<id>/…), so visiting /create never leaves empty drafts.
 */
export function NewLetterStudio({
  author,
  limits,
  canPublish,
  templateSlug,
  wax,
}: {
  author: StudioAuthor;
  limits: PlanLimits | null;
  canPublish: boolean;
  templateSlug?: string;
  wax?: string;
}) {
  const [persistence] = useState(() => memoryPersistence());
  return (
    <StudioProvider
      initial={blankDraft('new', templateSlug ? { templateSlug } : {})}
      author={author}
      limits={limits}
      canPublish={canPublish}
      persistence={persistence}
    >
      <NewLetterForm templateSlug={templateSlug} wax={wax} />
    </StudioProvider>
  );
}

function NewLetterForm({ templateSlug, wax }: { templateSlug?: string; wax?: string }) {
  const t = useTranslations('studio');
  const tErrors = useTranslations('studio.errors');
  const router = useRouter();
  const { draft, replace } = useStudio();
  const [custom, setCustom] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<StudioErrorCode | null>(null);

  const create = async (occasion: LetterOccasion, next: 'occasion' | 'recipient') => {
    setBusy(true);
    setError(null);
    const result = await createDraftAction({
      templateSlug,
      wax,
      ...(occasion === 'custom' ? { occasionCustom: custom.trim() } : { occasion }),
    });
    if (!result.ok) {
      setBusy(false);
      setError(result.code);
      return;
    }
    router.replace(`/create/${result.id}/${next}`);
  };

  return (
    <StudioFrame
      step="occasion"
      title={t('titleNew')}
      status={<SaveStatus />}
      hrefFor={() => null}
      exit={
        <Link
          href={routes.dashboard}
          className="flex min-h-11 shrink-0 items-center text-[14px] text-ink"
        >
          {t('exit')}
        </Link>
      }
      railExit={
        <Link
          href={routes.dashboard}
          className="flex min-h-11 items-center self-start text-[14px] font-medium text-ink"
        >
          {t('rail.saveAndExit')}
        </Link>
      }
      preview={<LivePreview stage="arrival" fullHref={routes.create} />}
    >
      <StepBody
        title={t('occasion.title')}
        intro={t('occasion.intro')}
        footer={
          <StepFooter
            backHref={null}
            next={
              <Button
                type="button"
                size="lg"
                disabled={!custom.trim() || busy}
                loading={busy}
                loadingLabel={t('occasion.starting')}
                onClick={() => void create('custom', 'recipient')}
              >
                {t('nav.next.occasion')}
              </Button>
            }
          />
        }
      >
        <OccasionChoices
          occasion={draft.occasion}
          custom={custom}
          disabled={busy}
          onPick={(occasion) => {
            replace({ ...draft, occasion, occasionCustom: null });
            setCustom('');
            void create(occasion, 'occasion');
          }}
          onCustom={(text) => {
            setCustom(text);
            replace({
              ...draft,
              occasion: text.trim() ? 'custom' : null,
              occasionCustom: text.trim() || null,
            });
          }}
        />
        {busy ? (
          <p role="status" className="m-0 text-[14px] text-ink-muted">
            {t('occasion.starting')}
          </p>
        ) : null}
        {error ? (
          <InlineMessage
            tone="error"
            action={
              error === 'sessionExpired' ? (
                <Link
                  href={routes.login}
                  className="flex min-h-11 items-center font-medium text-error"
                >
                  {t('save.signIn')}
                </Link>
              ) : undefined
            }
          >
            {tErrors(error)}
          </InlineMessage>
        ) : null}
      </StepBody>
    </StudioFrame>
  );
}
