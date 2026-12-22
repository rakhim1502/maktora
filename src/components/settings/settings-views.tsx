'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ButtonLink } from '@/components/ui/button-link';
import { Button } from '@/components/ui/button';
import { InlineMessage } from '@/components/ui/inline-message';
import { useToast } from '@/components/ui/toast';
import { routes } from '@/config/routes';
import type { Entitlements } from '@/features/billing/entitlements';
import type { SettingsErrorCode } from '@/features/profiles/server/actions';
import {
  analyticsLevelFrom,
  analyticsSwitches,
  DELETE_PHRASES,
  matchesDeletePhrase,
  RETENTION_POLICIES,
  type AccountSettings,
  type RetentionPolicy,
} from '@/features/profiles/settings';
import { useLocale } from 'next-intl';
import { cn } from '@/lib/utils/cn';
import { useSettingsServices } from './services';
import { TelegramControls } from './telegram-section';
import { TwoStepControl } from './two-step';

/**
 * D7 "Hisob" and D8 "Maxfiylik". Every change saves at once (no "Save"
 * button in the design); a failed save puts the control back and says why.
 */

export function SettingsSection({
  title,
  intro,
  first = false,
  children,
}: {
  title: string;
  intro?: string;
  first?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <section
      aria-labelledby={id}
      className={cn(
        'flex flex-wrap gap-x-12 gap-y-5 border-t py-[26px]',
        first ? 'border-ink' : 'border-ink/16',
      )}
    >
      <div className="flex flex-[1_1_240px] flex-col gap-1.5">
        <h2 id={id} className="m-0 font-serif text-[28px] leading-[1.1] font-normal">
          {title}
        </h2>
        {intro ? (
          <p className="m-0 max-w-[300px] text-[14px] leading-[1.55] text-ink-muted">{intro}</p>
        ) : null}
      </div>
      <div className="flex min-w-0 flex-[2_1_420px] flex-col gap-[18px]">{children}</div>
    </section>
  );
}

/** A setting with its switch on the right (D7, D8). */
export function SwitchRow({
  label,
  hint,
  checked,
  onChange,
  disabled,
  note,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange?: (value: boolean) => void;
  disabled?: boolean;
  note?: string;
}) {
  const id = useId();
  return (
    <div className="flex items-center justify-between gap-5 border-b border-ink/10 pb-3.5">
      <div className="flex flex-col gap-[3px]">
        <span id={`${id}-label`} className="text-[15px]">
          {label}
        </span>
        {hint ? (
          <span id={`${id}-hint`} className="text-[13px] text-ink-muted">
            {hint}
          </span>
        ) : null}
        {note ? <span className="text-[12px] text-gold-ink">{note}</span> : null}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={`${id}-label`}
        aria-describedby={hint ? `${id}-hint` : undefined}
        aria-disabled={disabled || undefined}
        onClick={() => !disabled && onChange?.(!checked)}
        className={cn(
          'flex h-11 flex-none cursor-pointer items-center border-0 bg-transparent p-0',
          disabled && 'cursor-not-allowed opacity-60',
        )}
      >
        <span
          aria-hidden
          className={cn(
            'flex h-[30px] w-[52px] items-center rounded-full p-[3px] transition-colors duration-[250ms] ease-paper',
            checked ? 'bg-burgundy' : 'bg-ink/25',
          )}
        >
          <span
            className={cn(
              'size-6 rounded-full bg-ivory shadow-[0_1px_2px_rgb(41_37_34/0.25)] transition-transform duration-[250ms] ease-paper',
              checked ? 'translate-x-[22px]' : 'translate-x-0',
            )}
          />
        </span>
      </button>
    </div>
  );
}

function useSettingsError() {
  const t = useTranslations('settings.errors');
  return (code: SettingsErrorCode) => t(code);
}

/** Saves one change, keeping the previous value if the server refuses. */
function useSaver<T extends AccountSettings>(initial: T) {
  const services = useSettingsServices();
  const { toast } = useToast();
  const errorText = useSettingsError();
  const [values, setValues] = useState(initial);
  const save = async (
    next: Partial<AccountSettings>,
    patch: Parameters<typeof services.update>[0],
  ) => {
    const before = values;
    setValues({ ...values, ...next });
    const result = await services.update(patch);
    if (!result.ok) {
      setValues(before);
      toast({ message: errorText(result.code) });
      return false;
    }
    return true;
  };
  return { values, setValues, save, services, toast, errorText };
}

// ── D7 · Hisob ───────────────────────────────────────────────────────────────

export function AccountSettingsView({
  settings,
  plan,
  planRenewsOn,
  notices = {},
}: {
  settings: AccountSettings;
  plan: Pick<Entitlements, 'label' | 'source' | 'unusedCredits'>;
  planRenewsOn: string | null;
  /** Results of returning from Telegram or from an email link. */
  notices?: {
    telegram?: 'linked' | 'taken' | 'failed' | null;
    email?: 'added' | 'taken' | 'expired' | null;
  };
}) {
  const t = useTranslations('settings.account');
  const { values, save, services, toast, errorText } = useSaver(settings);
  const [name, setName] = useState(settings.displayName);
  const [nameState, setNameState] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [email, setEmail] = useState(settings.email ?? '');
  const [emailState, setEmailState] = useState<'idle' | 'saving' | 'sent'>('idle');
  const [emailError, setEmailError] = useState<string | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const ids = useId();

  // Name autosaves a moment after typing stops ("Saqlandi").
  useEffect(() => () => window.clearTimeout(timer.current), []);
  const onName = (value: string) => {
    setName(value);
    window.clearTimeout(timer.current);
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > 80) {
      setNameState('error');
      return;
    }
    setNameState('saving');
    timer.current = window.setTimeout(async () => {
      const result = await services.update({ displayName: trimmed });
      setNameState(result.ok ? 'saved' : 'error');
      if (result.ok) services.refresh();
      else toast({ message: errorText(result.code) });
    }, 700);
  };

  const submitEmail = async () => {
    setEmailError(null);
    setEmailState('saving');
    const result = await services.changeEmail(email.trim());
    if (result.ok) setEmailState('sent');
    else {
      setEmailState('idle');
      setEmailError(
        result.code === 'emailTaken' ? t('profile.emailTaken') : errorText(result.code),
      );
    }
  };

  const sample = (values.displayName || name || 'Maktora').split(' ')[0];
  const field =
    'min-h-12 w-full rounded-xs border border-ink/35 bg-paper px-3.5 text-[15px] text-ink';

  return (
    <div className="flex flex-col">
      <SettingsSection title={t('profile.title')} intro={t('profile.intro')} first>
        {notices.email ? (
          <InlineMessage tone={notices.email === 'added' ? 'success' : 'error'}>
            {notices.email === 'added'
              ? t('profile.emailAdded')
              : notices.email === 'taken'
                ? t('profile.emailTaken')
                : t('profile.emailAddExpired')}
          </InlineMessage>
        ) : null}
        <div className="grid gap-[18px] tablet:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <label htmlFor={`${ids}-name`} className="text-[13px] text-ink-soft">
              {t('profile.name')}
            </label>
            <input
              id={`${ids}-name`}
              type="text"
              autoComplete="name"
              maxLength={80}
              value={name}
              onChange={(e) => onName(e.target.value)}
              aria-describedby={`${ids}-name-state`}
              aria-invalid={nameState === 'error' || undefined}
              className={cn(field, nameState === 'saved' && 'border-success')}
            />
            <span id={`${ids}-name-state`} role="status" className="min-h-5 text-[12px]">
              {nameState === 'saved' ? (
                <span className="text-success">{t('profile.saved')}</span>
              ) : nameState === 'saving' ? (
                <span className="text-ink-muted">{t('profile.saving')}</span>
              ) : nameState === 'error' && (!name.trim() || name.trim().length > 80) ? (
                <span className="text-error">{t('profile.nameError')}</span>
              ) : null}
            </span>
          </div>
          <form
            className="flex flex-col gap-1.5"
            onSubmit={(e) => {
              e.preventDefault();
              void submitEmail();
            }}
          >
            <label htmlFor={`${ids}-email`} className="text-[13px] text-ink-soft">
              {t('profile.email')}
            </label>
            <input
              id={`${ids}-email`}
              type="email"
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailState('idle');
              }}
              aria-describedby={`${ids}-email-note`}
              aria-invalid={emailError ? true : undefined}
              className={field}
            />
            <span id={`${ids}-email-note`} className="text-[12px] leading-[1.5] text-ink-muted">
              {emailState === 'sent' ? (
                <span role="status" className="text-success">
                  {settings.email
                    ? t('profile.emailSent', { email: email.trim() })
                    : t('profile.emailAddSent', { email: email.trim() })}
                </span>
              ) : emailError ? (
                <span role="alert" className="text-error">
                  {emailError}
                </span>
              ) : settings.email ? (
                t('profile.emailNote')
              ) : (
                t('profile.emailNoneNote')
              )}
            </span>
            {email.trim() &&
            email.trim().toLowerCase() !== (settings.email ?? '').toLowerCase() &&
            emailState !== 'sent' ? (
              <Button
                type="submit"
                variant="secondary"
                size="sm"
                className="self-start"
                loading={emailState === 'saving'}
              >
                {settings.email ? t('profile.emailChange') : t('profile.emailAdd')}
              </Button>
            ) : null}
          </form>
        </div>
        <div className="flex flex-col gap-2.5">
          <span id={`${ids}-sig`} className="text-[13px] text-ink-soft">
            {t('profile.signature')}
          </span>
          <div role="radiogroup" aria-labelledby={`${ids}-sig`} className="flex flex-wrap gap-3">
            {(['script', 'serif'] as const).map((style) => {
              const checked = values.signatureStyle === style;
              return (
                <button
                  key={style}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={() =>
                    !checked && void save({ signatureStyle: style }, { signatureStyle: style })
                  }
                  className={cn(
                    'flex min-h-[84px] min-w-[150px] cursor-pointer flex-col items-start gap-1.5 rounded-xs border px-[18px] py-3 text-left',
                    checked ? 'border-burgundy bg-paper' : 'border-ink/25 bg-transparent',
                  )}
                >
                  <span
                    aria-hidden
                    className={cn(
                      'leading-none',
                      style === 'script'
                        ? 'font-script text-[34px] text-burgundy'
                        : 'font-serif text-[30px] italic',
                    )}
                  >
                    {sample}
                  </span>
                  <span className="text-[13px] text-ink-soft">
                    {style === 'script'
                      ? t('profile.signatureScript')
                      : t('profile.signatureSerif')}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </SettingsSection>

      {settings.telegram.available || settings.telegram.linked ? (
        <SettingsSection title={t('telegram.title')} intro={t('telegram.intro')}>
          <TelegramControls
            telegram={settings.telegram}
            hasEmail={settings.email !== null}
            channel={values.notifyChannel}
            onChannel={(channel) =>
              void save({ notifyChannel: channel }, { notifyChannel: channel })
            }
            initialNotice={notices.telegram ?? null}
          />
        </SettingsSection>
      ) : null}

      <SettingsSection title={t('notifications.title')} intro={t('notifications.intro')}>
        <SwitchRow
          label={t('notifications.opened')}
          hint={t('notifications.openedHint')}
          checked={values.notifyOnOpen}
          onChange={(v) => void save({ notifyOnOpen: v }, { notifyOnOpen: v })}
        />
        <SwitchRow
          label={t('notifications.reaction')}
          hint={t('notifications.reactionHint')}
          checked={values.notifyOnReaction}
          onChange={(v) => void save({ notifyOnReaction: v }, { notifyOnReaction: v })}
        />
        <SwitchRow
          label={t('notifications.reminder')}
          hint={t('notifications.reminderHint')}
          checked={values.notifyBeforeReveal}
          onChange={(v) => void save({ notifyBeforeReveal: v }, { notifyBeforeReveal: v })}
        />
      </SettingsSection>

      <SettingsSection title={t('plan.title')} intro={t('plan.intro')}>
        <div className="flex flex-wrap items-center justify-between gap-4 rounded-xs bg-linen px-5 py-4">
          <div className="flex flex-col gap-1">
            <span className="font-serif text-[24px] leading-none">
              {plan.label ? t(`plan.${plan.label}`) : t('plan.none')}
            </span>
            <span className="text-[13px] text-ink-muted">
              {plan.source === 'preBilling'
                ? t('plan.early')
                : planRenewsOn
                  ? t('plan.renews', { date: planRenewsOn })
                  : plan.unusedCredits > 0
                    ? t('plan.credits', { count: plan.unusedCredits })
                    : null}
            </span>
          </div>
          {/* "To‘lovlarni boshqarish" arrives with billing; nothing to manage yet. */}
          <ButtonLink href={routes.pricing} variant="secondary" size="sm">
            {t('plan.change')}
          </ButtonLink>
        </div>
      </SettingsSection>
    </div>
  );
}

// ── D8 · Maxfiylik ───────────────────────────────────────────────────────────

export function PrivacySettingsView({ settings }: { settings: AccountSettings }) {
  const t = useTranslations('settings.privacy');
  const locale = useLocale() as 'uz' | 'en';
  const { values, save, services, toast } = useSaver(settings);
  const switches = analyticsSwitches(values.analyticsLevel);
  const [exporting, setExporting] = useState(false);
  const [typed, setTyped] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const errorText = useSettingsError();
  const ids = useId();

  const setSwitches = (next: { opening: boolean; moments: boolean }) => {
    const level = analyticsLevelFrom(next);
    void save({ analyticsLevel: level }, { analyticsLevel: level });
  };

  const download = async () => {
    setExporting(true);
    try {
      const response = await fetch(services.exportUrl, { cache: 'no-store' });
      if (!response.ok) {
        toast({
          message:
            response.status === 429 ? t('security.exportRateLimited') : t('security.exportFailed'),
        });
        return;
      }
      const blob = await response.blob();
      const name =
        /filename="([^"]+)"/u.exec(response.headers.get('content-disposition') ?? '')?.[1] ??
        'maktora.json';
      const a = document.createElement('a');
      a.href = URL.createObjectURL(blob);
      a.download = name;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
    } catch {
      toast({ message: t('security.exportFailed') });
    } finally {
      setExporting(false);
    }
  };

  const confirmed = matchesDeletePhrase(typed);
  const deleteAccount = async () => {
    if (!confirmed || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      const result = await services.deleteAccount(typed);
      // On success the server signs out and redirects; nothing returns here.
      if (result && !result.ok) setDeleteError(errorText(result.code));
    } catch (error) {
      // A redirect from the server action surfaces as a navigation, not an error.
      if (!(error instanceof Error && /NEXT_REDIRECT/u.test(error.message))) {
        setDeleteError(errorText('generic'));
      }
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex flex-col">
      <SettingsSection title={t('recipients.title')} intro={t('recipients.intro')} first>
        <SwitchRow
          label={t('recipients.hideNames')}
          hint={t('recipients.hideNamesHint')}
          checked
          disabled
          note={t('recipients.hideNamesAlways')}
        />
        <p className="m-0 flex items-start gap-2.5 text-[13px] leading-[1.55] text-ink-soft">
          <span aria-hidden className="mt-1.5 size-1.5 flex-none rotate-45 bg-gold" />
          {t('recipients.disclosure')}
        </p>
      </SettingsSection>

      <SettingsSection title={t('you.title')} intro={t('you.intro')}>
        <SwitchRow
          label={t('you.opening')}
          hint={t('you.openingHint')}
          checked={switches.opening}
          onChange={(v) => setSwitches({ opening: v, moments: v && switches.moments })}
        />
        <SwitchRow
          label={t('you.moments')}
          hint={t('you.momentsHint')}
          checked={switches.moments}
          onChange={(v) => setSwitches({ opening: v || switches.opening, moments: v })}
        />
      </SettingsSection>

      <SettingsSection title={t('retention.title')} intro={t('retention.intro')}>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={`${ids}-retention`} className="text-[13px] text-ink-soft">
            {t('retention.label')}
          </label>
          <select
            id={`${ids}-retention`}
            value={values.retentionPolicy}
            onChange={(e) => {
              const policy = e.target.value as RetentionPolicy;
              void save({ retentionPolicy: policy }, { retentionPolicy: policy });
            }}
            className="min-h-12 w-full max-w-[420px] rounded-xs border border-ink/35 bg-paper px-3 text-[15px] text-ink"
          >
            {RETENTION_POLICIES.map((p) => (
              <option key={p} value={p}>
                {t(`retention.${p}`)}
              </option>
            ))}
          </select>
          <span className="text-[12px] text-ink-muted">{t('retention.note')}</span>
        </div>
      </SettingsSection>

      <SettingsSection title={t('security.title')}>
        <TwoStepControl enabled={settings.twoStep} />
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-ink/10 pb-3.5">
          <div className="flex max-w-[460px] flex-col gap-[3px]">
            <span className="text-[15px]">{t('security.export')}</span>
            <span className="text-[13px] text-ink-muted">{t('security.exportHint')}</span>
          </div>
          <Button
            variant="secondary"
            onClick={() => void download()}
            loading={exporting}
            loadingLabel={t('security.exporting')}
          >
            {t('security.exportButton')}
          </Button>
        </div>
      </SettingsSection>

      <SettingsSection title={t('leave.title')}>
        <div className="flex flex-col gap-3">
          <span className="text-[15px]">{t('leave.delete')}</span>
          <span className="max-w-[520px] text-[13px] leading-[1.55] text-ink-muted">
            {t('leave.deleteHint')}
          </span>
          <label htmlFor={`${ids}-confirm`} className="mt-1 text-[13px] text-ink-soft">
            {t.rich('leave.confirmLabel', {
              phrase: DELETE_PHRASES[locale],
              strong: (chunks) => <strong className="font-medium text-ink">{chunks}</strong>,
            })}
          </label>
          <div className="flex flex-wrap gap-3">
            <input
              id={`${ids}-confirm`}
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              className="min-h-12 w-[min(280px,100%)] rounded-xs border border-ink/35 bg-paper px-3.5 text-[15px]"
            />
            <Button
              variant="danger"
              disabled={!confirmed}
              aria-disabled={!confirmed}
              loading={deleting}
              loadingLabel={t('leave.deleting')}
              onClick={() => void deleteAccount()}
              className="min-h-12"
            >
              {t('leave.button')}
            </Button>
          </div>
          {deleteError ? (
            <p role="alert" className="m-0 text-[13px] text-error">
              {deleteError}
            </p>
          ) : null}
        </div>
      </SettingsSection>
    </div>
  );
}
