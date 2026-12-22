'use client';

import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { TextField } from '@/components/ui/field';
import { shortId } from '@/features/admin/model';
import { useAdminRunner, useAdminServices } from './services';

/** Close a letter's link (asks first), or let its sender make a new one. */
export function LetterControl({ letterId, closed }: { letterId: string; closed: boolean }) {
  const t = useTranslations('admin');
  const { busy, run, services } = useAdminRunner();
  const [asking, setAsking] = useState(false);
  const id = shortId(letterId);

  if (closed) {
    return (
      <Button
        variant="neutral"
        size="sm"
        className="whitespace-nowrap"
        aria-label={`${t('letters.allow')}: ${id}`}
        loading={busy}
        onClick={() => void run(() => services.allowLetter(letterId), t('done.allow'))}
      >
        {t('letters.allow')}
      </Button>
    );
  }
  return (
    <>
      <Button
        variant="neutral"
        size="sm"
        className="whitespace-nowrap"
        aria-label={`${t('letters.close')}: ${id}`}
        onClick={() => setAsking(true)}
      >
        {t('letters.close')}
      </Button>
      {/* The table right-aligns this cell; the dialog keeps its own alignment. */}
      <span className="text-left">
        <ConfirmDialog
          open={asking}
          onClose={() => setAsking(false)}
          onConfirm={async () => {
            await run(() => services.closeLetter(letterId), t('done.close'));
            setAsking(false);
          }}
          loading={busy}
          eyebrow={t('dialogs.eyebrow')}
          title={t('dialogs.close.title', { id })}
          body={t('dialogs.close.body')}
          cancelLabel={t('dialogs.cancel')}
          confirmLabel={t('dialogs.close.confirm')}
          confirmLoadingLabel={t('dialogs.working')}
        />
      </span>
    </>
  );
}

/** From a reported link to its letter. The link goes in a request body, never an address. */
export function FindLetter() {
  const t = useTranslations('admin');
  const services = useAdminServices();
  const [link, setLink] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="flex flex-col gap-3 tablet:flex-row tablet:items-start"
      onSubmit={async (event) => {
        event.preventDefault();
        if (busy) return;
        setBusy(true);
        setError(null);
        const result = await services.findLetter(link);
        setBusy(false);
        if (result.ok) {
          setLink('');
          services.showLetter(result.id);
        } else {
          setError(
            result.code === 'invalid' || result.code === 'notFound'
              ? t(`letters.find.${result.code}`)
              : t(`errors.${result.code}`),
          );
        }
      }}
    >
      <TextField
        label={t('letters.find.label')}
        value={link}
        onChange={(e) => setLink(e.target.value)}
        error={error ?? undefined}
        autoComplete="off"
        spellCheck={false}
        inputMode="url"
        containerClassName="flex-1"
      />
      {/* Level with the field, below its label. */}
      <Button
        type="submit"
        variant="secondary"
        className="tablet:mt-[30px]"
        loading={busy}
        loadingLabel={t('letters.find.loading')}
      >
        {t('letters.find.submit')}
      </Button>
    </form>
  );
}
