'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useTranslations } from 'next-intl';
import { useState } from 'react';
import { useForm, type FieldValues, type Path, type UseFormSetError } from 'react-hook-form';
import { Button } from '@/components/ui/button';
import { TextField } from '@/components/ui/field';
import { InlineMessage } from '@/components/ui/inline-message';
import { PasswordField } from '@/components/ui/password-field';
import { routes } from '@/config/routes';
import {
  forgotPasswordSchema,
  PASSWORD_MIN,
  registerSchema,
  signInSchema,
  toValidationCode,
  updatePasswordSchema,
  VALIDATION_PARAMS,
  type ForgotPasswordValues,
  type RegisterValues,
  type SignInValues,
  type UpdatePasswordValues,
} from '@/features/auth/schemas';
import {
  registerAction,
  requestPasswordResetAction,
  signInAction,
  signInWithOAuthAction,
  updatePasswordAction,
  type AuthActionResult,
} from '@/features/auth/server/actions';
import type { OAuthProvider } from '@/lib/env';
import { startTelegramAction } from '@/features/auth/server/telegram-actions';
import { Link } from '@/i18n/navigation';

/**
 * A7 forms: sign in, create account, forgot and reset password, social sign-in.
 *
 * Zod validates in the browser for instant, translated feedback; the server
 * action validates again and is the authority. A successful sign-in redirects
 * on the server; everything else comes back as a result the form explains.
 */

/** Turns a validation code from Zod or the server into translated text. */
function useFieldError() {
  const t = useTranslations('validation');
  return (message: string | undefined) => {
    const code = toValidationCode(message);
    return code ? t(code, VALIDATION_PARAMS[code]) : undefined;
  };
}

type Notice =
  | { tone: 'success'; result: Extract<AuthActionResult, { status: 'sent' }> }
  | { tone: 'error' | 'warning'; result: Extract<AuthActionResult, { status: 'error' }> };

/** Applies a server result: field errors go to fields, anything else becomes a notice. */
function applyResult<T extends FieldValues>(
  result: AuthActionResult | undefined,
  setError: UseFormSetError<T>,
): Notice | null {
  // A redirect (successful sign-in) never returns a value.
  if (!result) return null;
  if (result.status === 'invalid') {
    for (const [field, code] of Object.entries(result.fieldErrors)) {
      setError(field as Path<T>, { message: code });
    }
    return null;
  }
  if (result.status === 'sent') return { tone: 'success', result };
  // Outages are not the user's fault: a warning, not an error.
  const outage = result.code === 'unavailable' || result.code === 'emailUnavailable';
  return { tone: outage ? 'warning' : 'error', result };
}

function FormNotice({ notice }: { notice: Notice | null }) {
  const t = useTranslations('auth');
  if (!notice) return null;
  if (notice.tone === 'success') {
    return (
      <InlineMessage tone="success">
        <strong className="mb-1 block font-medium">{t('sentTitle')}</strong>
        {t(`sent.${notice.result.kind}`, { email: notice.result.email })}
      </InlineMessage>
    );
  }
  const { code } = notice.result;
  return (
    <InlineMessage tone={notice.tone}>
      {code === 'unavailable' ? t('unavailable') : t(`errors.${code}`)}
    </InlineMessage>
  );
}

const fieldClass = 'min-h-[52px]';

export function SignInForm({ next }: { next?: string }) {
  const t = useTranslations('auth');
  const fieldError = useFieldError();
  const [notice, setNotice] = useState<Notice | null>(null);
  const form = useForm<SignInValues>({
    resolver: zodResolver(signInSchema),
    defaultValues: { email: '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setNotice(null);
    setNotice(applyResult(await signInAction(values, next), form.setError));
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <TextField
        label={t('emailLabel')}
        type="email"
        autoComplete="email"
        inputMode="email"
        placeholder={t('emailPlaceholder')}
        error={fieldError(errors.email?.message)}
        className={fieldClass}
        {...form.register('email')}
      />
      <PasswordField
        label={t('passwordLabel')}
        labelAside={
          <Link
            href={routes.forgotPassword}
            className="inline-flex min-h-11 items-center link-underline text-small text-ink-muted hover:text-ink"
          >
            {t('forgot')}
          </Link>
        }
        autoComplete="current-password"
        help={t('signInHint')}
        error={fieldError(errors.password?.message)}
        showText={t('showPassword')}
        hideText={t('hidePassword')}
        showLabel={t('showPasswordLabel')}
        hideLabel={t('hidePasswordLabel')}
        {...form.register('password')}
      />
      <FormNotice notice={notice} />
      <Button
        type="submit"
        size="lg"
        fullWidth
        className="min-h-[54px]"
        loading={isSubmitting}
        loadingLabel={t('submittingSignIn')}
      >
        {t('submitSignIn')}
      </Button>
    </form>
  );
}

export function RegisterForm({ next }: { next?: string }) {
  const t = useTranslations('auth');
  const fieldError = useFieldError();
  const [notice, setNotice] = useState<Notice | null>(null);
  const form = useForm<RegisterValues>({
    resolver: zodResolver(registerSchema),
    defaultValues: { name: '', email: '', password: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setNotice(null);
    // The account's time zone, for greetings and reveal times; the database
    // checks it against the real zone list.
    const timezone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    setNotice(applyResult(await registerAction(values, { timezone, next }), form.setError));
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <TextField
        label={
          <>
            {t('nameLabel')} <span className="font-normal text-ink-muted">{t('nameHint')}</span>
          </>
        }
        autoComplete="name"
        placeholder={t('namePlaceholder')}
        error={fieldError(errors.name?.message)}
        className={fieldClass}
        {...form.register('name')}
      />
      <TextField
        label={t('emailLabel')}
        type="email"
        autoComplete="email"
        inputMode="email"
        placeholder={t('emailPlaceholder')}
        error={fieldError(errors.email?.message)}
        className={fieldClass}
        {...form.register('email')}
      />
      <PasswordField
        label={t('passwordLabel')}
        autoComplete="new-password"
        placeholder={t('passwordPlaceholder', { min: PASSWORD_MIN })}
        error={fieldError(errors.password?.message)}
        showText={t('showPassword')}
        hideText={t('hidePassword')}
        showLabel={t('showPasswordLabel')}
        hideLabel={t('hidePasswordLabel')}
        {...form.register('password')}
      />
      <FormNotice notice={notice} />
      <Button
        type="submit"
        size="lg"
        fullWidth
        className="min-h-[54px]"
        loading={isSubmitting}
        loadingLabel={t('submittingRegister')}
      >
        {t('submitRegister')}
      </Button>
    </form>
  );
}

export function ForgotPasswordForm() {
  const t = useTranslations('auth');
  const fieldError = useFieldError();
  const [notice, setNotice] = useState<Notice | null>(null);
  const form = useForm<ForgotPasswordValues>({
    resolver: zodResolver(forgotPasswordSchema),
    defaultValues: { email: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setNotice(null);
    setNotice(applyResult(await requestPasswordResetAction(values), form.setError));
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <TextField
        label={t('emailLabel')}
        type="email"
        autoComplete="email"
        inputMode="email"
        placeholder={t('emailPlaceholder')}
        error={fieldError(errors.email?.message)}
        className={fieldClass}
        {...form.register('email')}
      />
      <FormNotice notice={notice} />
      <Button
        type="submit"
        size="lg"
        fullWidth
        className="min-h-[54px]"
        loading={isSubmitting}
        loadingLabel={t('forgotSubmitting')}
      >
        {t('forgotSubmit')}
      </Button>
    </form>
  );
}

/** Reset password: sets a new password for the session opened by the emailed link. */
export function ResetPasswordForm() {
  const t = useTranslations('auth');
  const fieldError = useFieldError();
  const [notice, setNotice] = useState<Notice | null>(null);
  const form = useForm<UpdatePasswordValues>({
    resolver: zodResolver(updatePasswordSchema),
    defaultValues: { password: '' },
  });
  const { errors, isSubmitting } = form.formState;

  const onSubmit = form.handleSubmit(async (values) => {
    setNotice(null);
    setNotice(applyResult(await updatePasswordAction(values), form.setError));
  });

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-5">
      <PasswordField
        label={t('newPasswordLabel')}
        autoComplete="new-password"
        placeholder={t('passwordPlaceholder', { min: PASSWORD_MIN })}
        error={fieldError(errors.password?.message)}
        showText={t('showPassword')}
        hideText={t('hidePassword')}
        showLabel={t('showPasswordLabel')}
        hideLabel={t('hidePasswordLabel')}
        {...form.register('password')}
      />
      <FormNotice notice={notice} />
      <Button
        type="submit"
        size="lg"
        fullWidth
        className="min-h-[54px]"
        loading={isSubmitting}
        loadingLabel={t('resetSubmitting')}
      >
        {t('resetSubmit')}
      </Button>
    </form>
  );
}

/**
 * "yoki" + Telegram / Google / Apple (A7). Rendered only for providers that
 * are switched on and configured, so the buttons always work. Telegram comes
 * first: it is what most people here already use.
 */
export function OAuthButtons({
  providers,
  telegram = false,
  next,
}: {
  providers: OAuthProvider[];
  /** "Telegram orqali davom etish" is configured (lib/env isTelegramLoginEnabled). */
  telegram?: boolean;
  next?: string;
}) {
  const t = useTranslations('auth');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pending, setPending] = useState<OAuthProvider | 'telegram' | null>(null);
  if (providers.length === 0 && !telegram) return null;

  const start = async (provider: OAuthProvider) => {
    setPending(provider);
    setNotice(null);
    const result = await signInWithOAuthAction(provider, next);
    // On success the action redirects to the provider and never returns.
    setPending(null);
    setNotice(applyResult(result, () => undefined));
  };

  const startTelegram = async () => {
    setPending('telegram');
    setNotice(null);
    // On success the browser leaves for Telegram and this never returns.
    const result = await startTelegramAction('signIn', next).catch(() => null);
    setPending(null);
    if (result && result.ok) return;
    const code = result?.code === 'rateLimited' ? 'rateLimited' : 'unavailable';
    setNotice(applyResult({ status: 'error', code }, () => undefined));
  };

  const options: { key: OAuthProvider | 'telegram'; label: string; run: () => void }[] = [
    ...(telegram
      ? [{ key: 'telegram' as const, label: t('continueWithTelegram'), run: startTelegram }]
      : []),
    ...providers.map((provider) => ({
      key: provider,
      label: provider === 'google' ? t('continueWithGoogle') : t('continueWithApple'),
      run: () => void start(provider),
    })),
  ];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center gap-3.5 text-[12px] tracking-[0.14em] text-ink-muted uppercase">
        <span aria-hidden className="h-px flex-1 bg-ink/16" />
        {t('or')}
        <span aria-hidden className="h-px flex-1 bg-ink/16" />
      </div>
      <div className="grid grid-cols-[repeat(auto-fit,minmax(min(200px,100%),1fr))] gap-3">
        {options.map((option) => (
          <Button
            key={option.key}
            variant="secondary"
            size="lg"
            className="min-h-[52px] tracking-normal"
            loading={pending === option.key}
            disabled={pending !== null}
            onClick={() => void option.run()}
          >
            {option.label}
          </Button>
        ))}
      </div>
      <FormNotice notice={notice} />
    </div>
  );
}
