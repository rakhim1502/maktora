'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import { qrMatrix, qrPath, qrPng } from '@/components/studio/sent/qr';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/confirm-dialog';
import { useToast } from '@/components/ui/toast';
import { letterDetailRoute } from '@/config/routes';
import type { LetterState } from '@/features/dashboard/model';
import type { DashboardErrorCode, DashboardResult } from '@/features/dashboard/server/actions';
import { studioPath } from '@/features/letters/steps';
import { Link, useRouter } from '@/i18n/navigation';
import { cn } from '@/lib/utils/cn';
import { useDashboardServices } from './services';

/**
 * "«…» uchun amallar" (D2, D4, D5, D6): every action on one letter, in a small
 * menu. Destructive ones ask first (E2 confirmation dialog, safe choice
 * focused); every outcome is said in a toast.
 */

export interface ActionLetter {
  id: string;
  title: string;
  state: LetterState;
  archived: boolean;
}

type Dialog = 'delete' | 'revoke' | 'regenerate' | 'qr' | null;

async function writeClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function useActionErrors() {
  const t = useTranslations('dashboard.errors');
  return (code: DashboardErrorCode) => t(code);
}

/** Runs one action: busy state, error toast, success toast, refresh. */
function useRunner() {
  const { toast } = useToast();
  const services = useDashboardServices();
  const errorText = useActionErrors();
  const [busy, setBusy] = useState(false);
  const run = async <T extends object>(
    action: () => Promise<DashboardResult<T>>,
    onOk: (result: { ok: true } & T) => void | Promise<void>,
  ) => {
    if (busy) return false;
    setBusy(true);
    try {
      const result = await action();
      if (!result.ok) {
        toast({ message: errorText(result.code) });
        return false;
      }
      await onOk(result);
      services.refresh();
      return true;
    } finally {
      setBusy(false);
    }
  };
  return { busy, run, toast, services };
}

export function LetterActions({
  letter,
  className,
  showDetails = true,
}: {
  letter: ActionLetter;
  className?: string;
  /** Off on the details page itself. */
  showDetails?: boolean;
}) {
  const t = useTranslations('dashboard');
  const router = useRouter();
  const { busy, run, toast, services } = useRunner();
  const [open, setOpen] = useState(false);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [qrUrl, setQrUrl] = useState<string | null>(null);
  const menuId = useId();
  const root = useRef<HTMLDivElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);

  const draft = letter.state === 'draft';
  const sealed = !draft;
  const live = letter.state !== 'draft' && letter.state !== 'revoked';
  const editable =
    letter.state === 'draft' || letter.state === 'scheduled' || letter.state === 'delivered';

  // Close on outside click or Esc; Esc returns focus to the button.
  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        toggle.current?.focus();
      }
    };
    document.addEventListener('pointerdown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const choose = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };

  const copyLink = () =>
    run(
      () => services.copyLink(letter.id),
      async (r) => {
        const copied = await writeClipboard(r.url);
        toast({ message: copied ? t('actions.copied') : t('errors.copyFailed', { url: r.url }) });
      },
    );

  const showQr = async () => {
    setQrUrl(null);
    setDialog('qr');
    const ok = await run(
      () => services.copyLink(letter.id),
      (r) => setQrUrl(r.url),
    );
    if (!ok) setDialog(null);
  };

  const duplicate = () =>
    run(
      () => services.duplicate(letter.id),
      (r) => {
        toast({ message: t('actions.duplicated') });
        router.push(studioPath(r.id, 'letter'));
      },
    );

  const setArchived = (archived: boolean) =>
    run(
      () => services.setArchived(letter.id, archived),
      () => toast({ message: archived ? t('actions.archived') : t('actions.unarchived') }),
    );

  const confirm = async () => {
    if (dialog === 'delete') {
      await run(
        () => services.remove(letter.id),
        () => {
          setDialog(null);
          toast({ message: draft ? t('actions.draftDeleted') : t('actions.deleted') });
        },
      );
    } else if (dialog === 'revoke') {
      await run(
        () => services.revoke(letter.id),
        () => {
          setDialog(null);
          toast({ message: t('actions.revoked') });
        },
      );
    } else if (dialog === 'regenerate') {
      await run(
        () => services.regenerate(letter.id),
        async (r) => {
          setDialog(null);
          const copied = await writeClipboard(r.url);
          toast({ message: copied ? t('actions.regenerated') : t('actions.regeneratedNoCopy') });
        },
      );
    }
  };

  const items: { key: string; node: ReactNode }[] = [];
  const linkItem = (key: string, href: Parameters<typeof Link>[0]['href'], label: string) =>
    items.push({
      key,
      node: (
        <Link href={href} className={itemClass} onClick={() => setOpen(false)}>
          {label}
        </Link>
      ),
    });
  const buttonItem = (key: string, label: string, onClick: () => void, danger = false) =>
    items.push({
      key,
      node: (
        <button
          type="button"
          className={cn(itemClass, danger && 'text-error hover:text-error-hover')}
          onClick={choose(onClick)}
        >
          {label}
        </button>
      ),
    });

  if (draft) linkItem('continue', studioPath(letter.id, 'letter'), t('actions.continue'));
  if (sealed && showDetails)
    linkItem('details', letterDetailRoute(letter.id), t('actions.details'));
  linkItem('preview', studioPath(letter.id, 'preview'), t('actions.preview'));
  if (sealed && editable) linkItem('edit', studioPath(letter.id, 'letter'), t('actions.edit'));
  if (live) {
    buttonItem('copy', t('actions.copyLink'), () => void copyLink());
    buttonItem('qr', t('actions.qr'), () => void showQr());
  }
  buttonItem('duplicate', t('actions.duplicate'), () => void duplicate());
  if (sealed) buttonItem('regenerate', t('actions.regenerate'), () => setDialog('regenerate'));
  if (live) buttonItem('revoke', t('actions.revoke'), () => setDialog('revoke'));
  buttonItem(
    'archive',
    letter.archived ? t('actions.unarchive') : t('actions.archive'),
    () => void setArchived(!letter.archived),
  );
  buttonItem('delete', t('actions.delete'), () => setDialog('delete'), true);

  const dialogKey = dialog === 'delete' ? (draft ? 'deleteDraft' : 'deleteLetter') : dialog;

  return (
    <div ref={root} className={cn('relative', className)}>
      <button
        ref={toggle}
        type="button"
        aria-label={t('actions.menu', { title: letter.title })}
        aria-expanded={open}
        aria-controls={menuId}
        aria-busy={busy || undefined}
        onClick={() => setOpen((v) => !v)}
        className="flex size-11 cursor-pointer items-center justify-center rounded-xs border-0 bg-transparent text-ink hover:bg-linen"
      >
        <svg aria-hidden width="18" height="4" viewBox="0 0 18 4" fill="currentColor">
          <circle cx="2" cy="2" r="1.6" />
          <circle cx="9" cy="2" r="1.6" />
          <circle cx="16" cy="2" r="1.6" />
        </svg>
      </button>
      {open ? (
        <ul
          id={menuId}
          className="absolute top-full right-0 z-20 m-0 mt-1 flex w-60 list-none flex-col border border-ink/16 bg-ivory p-1.5 shadow-dialog"
        >
          {items.map((item) => (
            <li key={item.key} className="flex">
              {item.node}
            </li>
          ))}
        </ul>
      ) : null}

      {dialogKey && dialogKey !== 'qr' ? (
        <ConfirmDialog
          open
          onClose={() => setDialog(null)}
          onConfirm={confirm}
          loading={busy}
          tone={dialog === 'regenerate' ? 'primary' : 'danger'}
          eyebrow={t(`dialogs.${dialogKey}.eyebrow`)}
          title={t(`dialogs.${dialogKey}.title`, { title: letter.title })}
          body={t(`dialogs.${dialogKey}.body`)}
          cancelLabel={t(`dialogs.${dialogKey}.cancel`)}
          confirmLabel={t(`dialogs.${dialogKey}.confirm`)}
          confirmLoadingLabel={t(`dialogs.${dialogKey}.busy`)}
        />
      ) : null}
      {dialog === 'qr' ? (
        <QrDialog title={letter.title} url={qrUrl} onClose={() => setDialog(null)} />
      ) : null}
    </div>
  );
}

const itemClass =
  'flex min-h-11 w-full cursor-pointer items-center rounded-xs border-0 bg-transparent px-3 text-left text-[14px] text-ink no-underline hover:bg-linen hover:text-ink';

/** The letter's link as a QR code, with a PNG download (D2 "QR kod"). */
function QrDialog({
  title,
  url,
  onClose,
}: {
  title: string;
  url: string | null;
  onClose: () => void;
}) {
  const t = useTranslations('dashboard.dialogs.qr');
  const ref = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const id = useId();
  const matrix = useMemo(() => (url ? qrMatrix(url) : null), [url]);

  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
      closeRef.current?.focus();
    }
  }, []);

  const download = async () => {
    if (!matrix) return;
    const blob = await qrPng(matrix);
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${t('fileName')}.png`;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-body`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="m-auto w-[min(400px,calc(100vw-40px))] border border-ink/16 bg-ivory grain p-6 text-ink shadow-dialog backdrop:bg-ink/40"
    >
      <div className="flex flex-col gap-3">
        <span className="eyebrow">{t('eyebrow')}</span>
        <h2 id={`${id}-title`} className="m-0 font-serif text-[26px] leading-[1.1] font-normal">
          {t('title', { title })}
        </h2>
        <p id={`${id}-body`} className="m-0 text-[13px] leading-[1.55] text-ink-soft">
          {t('body')}
        </p>
        <div className="flex aspect-square items-center justify-center bg-paper p-5">
          {matrix ? (
            <svg
              role="img"
              aria-label={t('imageLabel')}
              viewBox={`-2 -2 ${matrix.length + 4} ${matrix.length + 4}`}
              className="size-full"
              shapeRendering="crispEdges"
            >
              <path d={qrPath(matrix)} fill="#292522" />
            </svg>
          ) : (
            <span role="status" className="text-[13px] text-ink-muted">
              {t('loading')}
            </span>
          )}
        </div>
        <div className="mt-1 flex flex-wrap justify-end gap-2">
          <Button ref={closeRef} variant="neutral" onClick={onClose}>
            {t('close')}
          </Button>
          <Button onClick={() => void download()} disabled={!matrix}>
            {t('download')}
          </Button>
        </div>
      </div>
    </dialog>
  );
}

/** D3's own "O‘chirish" button, with the design's confirmation dialog. */
export function DeleteDraftButton({ letter }: { letter: Pick<ActionLetter, 'id' | 'title'> }) {
  const t = useTranslations('dashboard');
  const { busy, run, toast, services } = useRunner();
  const [asking, setAsking] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setAsking(true)}
        className="min-h-11 cursor-pointer border-0 bg-transparent px-2 text-[13px] text-error underline-offset-2 hover:text-error-hover hover:underline"
      >
        {t('row.delete')}
      </button>
      {asking ? (
        <ConfirmDialog
          open
          onClose={() => setAsking(false)}
          onConfirm={() =>
            void run(
              () => services.remove(letter.id),
              () => {
                setAsking(false);
                toast({ message: t('actions.draftDeleted') });
              },
            )
          }
          loading={busy}
          eyebrow={t('dialogs.deleteDraft.eyebrow')}
          title={t('dialogs.deleteDraft.title', { title: letter.title })}
          body={t('dialogs.deleteDraft.body')}
          cancelLabel={t('dialogs.deleteDraft.cancel')}
          confirmLabel={t('dialogs.deleteDraft.confirm')}
          confirmLoadingLabel={t('dialogs.deleteDraft.busy')}
        />
      ) : null}
    </>
  );
}
