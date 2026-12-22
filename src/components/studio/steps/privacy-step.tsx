'use client';

import { useLocale, useTranslations } from 'next-intl';
import { useState, type KeyboardEvent } from 'react';
import { Button, InlineMessage } from '@/components/ui';
import { PasswordField } from '@/components/ui/password-field';
import {
  LOCK_ANSWERS_MAX,
  LOCK_ANSWER_MAX,
  LOCK_HINT_MAX,
  LOCK_PASSWORD_MAX,
  LOCK_PASSWORD_MIN,
  LOCK_QUESTION_MAX,
  normalizeAnswer,
  type LockInput,
} from '@/features/letters/lock';
import { EXPIRY_POLICIES, zonedToUtc, type ExpiryPolicy } from '@/features/letters/schedule';
import { STUDIO_CITIES, cityForZone, zoneFallbackName } from '@/features/letters/zones';
import { cn } from '@/lib/utils/cn';
import { formatLetterDate } from '@/lib/utils/letter-date';
import { useLetterNames } from '../names';
import { useStudioNav } from '../studio-chrome';
import { StepFooter } from '../step-layout';
import { useStudio } from '../studio-provider';
import { useNow } from '../use-now';

const fieldLabel = 'text-[13px] font-medium';
const control =
  'min-h-12 w-full rounded-xs border border-ink/35 bg-paper px-3.5 font-sans text-[15px] text-ink focus-visible:border-burgundy disabled:opacity-60';
const sectionTitle = 'm-0 text-[12px] font-medium tracking-[0.16em] text-gold-ink uppercase';

type LockType = 'none' | 'password' | 'question';

/** S07's lock: none, a password, or a question only the recipient can answer. */
function LockEditor({ disabled }: { disabled: boolean }) {
  const t = useTranslations('studio.privacy');
  const tErrors = useTranslations('studio.errors');
  const tAuth = useTranslations('auth');
  const { draft, persistence, setLock, flush } = useStudio();
  const { name } = useLetterNames();
  const lock = draft.lock;

  const [type, setType] = useState<LockType>(lock.type);
  const [password, setPassword] = useState('');
  const [changingPassword, setChangingPassword] = useState(!lock.hasPassword);
  const [question, setQuestion] = useState(lock.question ?? '');
  const [hint, setHint] = useState(lock.hint ?? '');
  const [answers, setAnswers] = useState<string[]>([]);
  const [answerDraft, setAnswerDraft] = useState('');
  const [replacingAnswers, setReplacingAnswers] = useState(lock.answerCount === 0);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [savedNote, setSavedNote] = useState(false);

  const save = async (input: LockInput) => {
    setSaving(true);
    setError(null);
    setSavedNote(false);
    // Pending edits go first: the lock bumps the letter's version, and an
    // autosave still carrying the old one would then look like a conflict.
    await flush();
    const result = await persistence.saveLock(draft.id, input);
    setSaving(false);
    if (!result.ok) {
      setError(tErrors(result.code));
      return;
    }
    setLock(result.lock, result.version);
    setPassword('');
    setAnswers([]);
    setChangingPassword(!result.lock.hasPassword);
    setReplacingAnswers(result.lock.answerCount === 0);
    setSavedNote(true);
  };

  const pickType = (next: LockType) => {
    setType(next);
    setSavedNote(false);
    setError(null);
    // "Qulfsiz" needs no secret: it takes effect at once.
    if (next === 'none' && lock.type !== 'none') void save({ type: 'none' });
  };

  const addAnswer = () => {
    const value = answerDraft.trim().slice(0, LOCK_ANSWER_MAX);
    if (!value || !normalizeAnswer(value)) return;
    setAnswers((list) =>
      list.some((a) => normalizeAnswer(a) === normalizeAnswer(value)) ||
      list.length >= LOCK_ANSWERS_MAX
        ? list
        : [...list, value],
    );
    setAnswerDraft('');
  };

  const onAnswerKey = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter' || event.key === ',') {
      event.preventDefault();
      addAnswer();
    } else if (event.key === 'Backspace' && !answerDraft && answers.length) {
      setAnswers((list) => list.slice(0, -1));
    }
  };

  const pendingAnswer = answerDraft.trim();
  const allAnswers = pendingAnswer ? [...answers, pendingAnswer] : answers;

  const unsaved =
    (type === 'password' && (lock.type !== 'password' || password.length > 0)) ||
    (type === 'question' &&
      (lock.type !== 'question' ||
        question.trim() !== (lock.question ?? '') ||
        hint.trim() !== (lock.hint ?? '') ||
        allAnswers.length > 0));

  const canSave =
    type === 'password'
      ? password.length >= LOCK_PASSWORD_MIN ||
        (lock.hasPassword && !changingPassword && lock.type !== 'password')
      : type === 'question'
        ? question.trim().length > 0 &&
          (allAnswers.length > 0 || (lock.answerCount > 0 && !replacingAnswers))
        : false;

  const submit = () => {
    if (type === 'password') {
      void save(password ? { type: 'password', password } : { type: 'password' });
    } else if (type === 'question') {
      void save({
        type: 'question',
        question: question.trim(),
        ...(allAnswers.length ? { answers: allAnswers } : {}),
        hint: hint.trim(),
      });
    }
  };

  return (
    <section
      aria-labelledby="lock-title"
      className="flex flex-col gap-3.5 border-b border-ink/14 pb-[18px]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="lock-title" className={sectionTitle}>
          {t('lock')}
        </h2>
        <div
          role="group"
          aria-label={t('lockType')}
          className="flex rounded-xs border border-ink/30"
        >
          {(['none', 'password', 'question'] as const).map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={type === l}
              disabled={disabled || saving}
              onClick={() => pickType(l)}
              className={cn(
                'min-h-11 cursor-pointer border-0 px-3.5 font-sans text-[13px] disabled:cursor-not-allowed',
                type === l ? 'bg-ink text-ivory' : 'bg-transparent text-ink',
              )}
            >
              {t(`locks.${l}`)}
            </button>
          ))}
        </div>
      </div>

      {type === 'none' ? <p className="m-0 text-[14px] text-ink-muted">{t('openNote')}</p> : null}

      {type === 'password' ? (
        <div className="flex max-w-[360px] flex-col gap-2">
          {lock.hasPassword && !changingPassword ? (
            <>
              <p className="m-0 text-[14px] text-ink">{t('passwordSaved')}</p>
              <button
                type="button"
                disabled={disabled}
                onClick={() => setChangingPassword(true)}
                className="min-h-11 cursor-pointer self-start border-0 bg-transparent p-0 font-sans text-[13px] font-medium text-burgundy underline underline-offset-4"
              >
                {t('changePassword')}
              </button>
            </>
          ) : (
            <PasswordField
              label={t('password')}
              help={t('passwordHint')}
              value={password}
              minLength={LOCK_PASSWORD_MIN}
              maxLength={LOCK_PASSWORD_MAX}
              autoComplete="new-password"
              showText={tAuth('showPassword')}
              hideText={tAuth('hidePassword')}
              showLabel={tAuth('showPasswordLabel')}
              hideLabel={tAuth('hidePasswordLabel')}
              disabled={disabled}
              onChange={(e) => setPassword(e.target.value)}
              error={
                password.length > 0 && password.length < LOCK_PASSWORD_MIN
                  ? t('passwordTooShort', { min: LOCK_PASSWORD_MIN })
                  : undefined
              }
            />
          )}
        </div>
      ) : null}

      {type === 'question' ? (
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(250px,100%),1fr))] gap-x-6 gap-y-3.5">
          <div className="flex flex-col gap-2">
            <label htmlFor="lock-question" className={fieldLabel}>
              {name ? t('question', { name }) : t('questionNoName')}
            </label>
            <input
              id="lock-question"
              type="text"
              value={question}
              maxLength={LOCK_QUESTION_MAX}
              disabled={disabled}
              onChange={(e) => setQuestion(e.target.value)}
              className={control}
            />
          </div>
          <div className="flex flex-col gap-2">
            <span id="answers-label" className={fieldLabel}>
              {t('answers')}
            </span>
            {lock.answerCount > 0 && !replacingAnswers ? (
              <>
                <p className="m-0 text-[14px] text-ink">
                  {t('answersSaved', { count: lock.answerCount })}
                </p>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={() => setReplacingAnswers(true)}
                  className="min-h-11 cursor-pointer self-start border-0 bg-transparent p-0 font-sans text-[13px] font-medium text-burgundy underline underline-offset-4"
                >
                  {t('replaceAnswers')}
                </button>
              </>
            ) : (
              <>
                <div
                  className="box-border flex min-h-12 flex-wrap items-center gap-1.5 rounded-xs border border-ink/35 bg-paper px-2 py-1.5 focus-within:border-burgundy"
                  aria-labelledby="answers-label"
                  role="group"
                >
                  {answers.map((a) => (
                    <span
                      key={a}
                      className="inline-flex h-11 items-center gap-0.5 bg-linen pl-2.5 text-[13px]"
                    >
                      {a}
                      <button
                        type="button"
                        aria-label={t('removeAnswer', { answer: a })}
                        onClick={() => setAnswers((list) => list.filter((x) => x !== a))}
                        className="size-11 cursor-pointer border-0 bg-transparent text-[16px]"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                  <input
                    type="text"
                    value={answerDraft}
                    aria-labelledby="answers-label"
                    aria-describedby="answers-hint"
                    placeholder={t('addAnswer')}
                    maxLength={LOCK_ANSWER_MAX}
                    disabled={disabled || answers.length >= LOCK_ANSWERS_MAX}
                    onChange={(e) => setAnswerDraft(e.target.value)}
                    onKeyDown={onAnswerKey}
                    onBlur={addAnswer}
                    className="min-h-9 min-w-[120px] flex-1 border-0 bg-transparent px-1 font-sans text-[14px] text-ink outline-none"
                  />
                </div>
                <span id="answers-hint" className="text-[12px] text-ink-muted">
                  {t('answersHint')}
                </span>
              </>
            )}
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="lock-hint" className={fieldLabel}>
              {t('hint')} <span className="font-normal text-ink-muted">{t('optional')}</span>
            </label>
            <input
              id="lock-hint"
              type="text"
              value={hint}
              maxLength={LOCK_HINT_MAX}
              disabled={disabled}
              onChange={(e) => setHint(e.target.value)}
              className={control}
            />
          </div>
        </div>
      ) : null}

      {type !== 'none' ? (
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="button"
            variant="secondary"
            onClick={submit}
            disabled={disabled || !canSave}
            loading={saving}
            loadingLabel={t('saveLock')}
          >
            {t('saveLock')}
          </Button>
          <span className="text-[13px] text-ink-muted" role="status">
            {unsaved ? t('lockUnsaved') : savedNote ? t('lockSaved') : ''}
          </span>
        </div>
      ) : null}
      {error ? <InlineMessage tone="error">{error}</InlineMessage> : null}
    </section>
  );
}

/** S07 · Kim va qachon ocha oladi. */
export function PrivacyStep() {
  const t = useTranslations('studio.privacy');
  const tNav = useTranslations('studio.nav');
  const tCities = useTranslations('studio.cities');
  const locale = useLocale();
  const { draft, author, edit, limits, readOnly } = useStudio();
  const { name } = useLetterNames();
  const nav = useStudioNav();
  const now = useNow();
  const locksIncluded = limits?.locksAndScheduling ?? true;
  const disabled = readOnly || !locksIncluded;

  const schedule = draft.schedule;
  const zone = schedule?.timeZone ?? author.timeZone;
  const cityName = (z: string) => {
    const id = cityForZone(z);
    return id ? tCities(id) : zoneFallbackName(z);
  };

  const zoneOptions = [
    { zone: author.timeZone, label: t('zoneMe', { city: cityName(author.timeZone) }) },
    ...STUDIO_CITIES.filter((c) => c.zone !== author.timeZone).map((c) => ({
      zone: c.zone,
      label: name
        ? t('zoneRecipient', { name, city: tCities(c.id) })
        : t('zoneRecipientNoName', { city: tCities(c.id) }),
    })),
  ];
  if (!zoneOptions.some((o) => o.zone === zone)) {
    zoneOptions.push({ zone, label: t('zoneRecipientNoName', { city: cityName(zone) }) });
  }

  const opensAt = schedule ? zonedToUtc(schedule, schedule.timeZone) : null;
  const inPast = opensAt && now ? opensAt <= now : false;
  const when = opensAt
    ? formatLetterDate(opensAt, locale, schedule!.timeZone, { weekday: 'long', time: true })
    : '';

  const setSchedule = (change: { date?: string; time?: string; timeZone?: string }) => {
    const date = change.date ?? schedule?.date ?? '';
    if (!date) {
      edit({ schedule: null });
      return;
    }
    edit({
      schedule: {
        date,
        time: change.time ?? schedule?.time ?? '09:00',
        timeZone: change.timeZone ?? zone,
      },
    });
  };

  return (
    <div className="box-border flex flex-1 flex-col gap-[18px] px-[clamp(20px,3cqi,56px)] pt-7 pb-6">
      <h1 className="m-0 font-serif text-[36px] leading-none font-normal tablet:text-[44px]">
        {t('title')}
      </h1>
      {!locksIncluded ? <InlineMessage tone="warning">{t('notIncluded')}</InlineMessage> : null}

      <LockEditor disabled={disabled} />

      <section aria-labelledby="time-title" className="flex flex-col gap-3.5">
        <h2 id="time-title" className={sectionTitle}>
          {t('opening')}
        </h2>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(150px,100%),1fr))] gap-x-5 gap-y-3.5">
          <div className="flex flex-col gap-2">
            <label htmlFor="open-date" className={fieldLabel}>
              {t('date')}
            </label>
            <input
              id="open-date"
              type="date"
              value={schedule?.date ?? ''}
              disabled={disabled}
              onChange={(e) => setSchedule({ date: e.target.value })}
              className={control}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="open-time" className={fieldLabel}>
              {t('time')}
            </label>
            <input
              id="open-time"
              type="time"
              value={schedule?.time ?? ''}
              disabled={disabled || !schedule}
              onChange={(e) => e.target.value && setSchedule({ time: e.target.value })}
              className={control}
            />
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="open-zone" className={fieldLabel}>
              {t('whose')}
            </label>
            <select
              id="open-zone"
              value={zone}
              disabled={disabled || !schedule}
              onChange={(e) => setSchedule({ timeZone: e.target.value })}
              className={control}
            >
              {zoneOptions.map((o) => (
                <option key={o.zone} value={o.zone}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-2">
            <label htmlFor="expiry" className={fieldLabel}>
              {t('expiry')}
            </label>
            <select
              id="expiry"
              value={draft.expiryPolicy}
              disabled={readOnly}
              aria-describedby="expiry-note"
              onChange={(e) => edit({ expiryPolicy: e.target.value as ExpiryPolicy })}
              className={control}
            >
              {EXPIRY_POLICIES.map((p) => (
                <option key={p} value={p}>
                  {t(`expiries.${p}`)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <p id="expiry-note" className="m-0 text-[12px] text-ink-muted">
          {t(`expiryNotes.${draft.expiryPolicy}`)}
        </p>
        {schedule && inPast ? (
          <InlineMessage tone="warning">{t('pastNote')}</InlineMessage>
        ) : (
          <p
            role="note"
            className="m-0 flex items-start gap-2.5 bg-panel px-3.5 py-3 text-[13px] leading-normal text-ink"
          >
            {schedule && when
              ? name
                ? t('scheduledNote', { when, name })
                : t('scheduledNoteNoName', { when })
              : t('immediateNote')}
          </p>
        )}
        {schedule && !disabled ? (
          <button
            type="button"
            onClick={() => edit({ schedule: null })}
            className="min-h-11 cursor-pointer self-start border-0 bg-transparent p-0 font-sans text-[13px] font-medium text-burgundy underline underline-offset-4"
          >
            {t('clearSchedule')}
          </button>
        ) : null}
      </section>

      <StepFooter
        backHref={nav.hrefFor('surprise')}
        next={{
          href: nav.hrefFor('preview'),
          label: name ? tNav('next.privacy', { name }) : tNav('next.privacyNoName'),
        }}
      />
    </div>
  );
}
