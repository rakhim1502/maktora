import { z } from 'zod';

/**
 * Account form validation, shared by the browser (instant feedback) and the
 * server actions (the authority). Error messages are i18n keys in the
 * `validation` namespace, never user-facing text, so both languages stay in
 * the message catalogues.
 */

export const NAME_MAX = 80;
export const PASSWORD_MIN = 10;
/**
 * Supabase Auth hashes passwords with bcrypt, which only reads the first 72
 * BYTES. Longer passwords would be silently truncated, so they are refused.
 */
export const PASSWORD_MAX_BYTES = 72;

export type ValidationCode =
  | 'emailRequired'
  | 'emailInvalid'
  | 'passwordRequired'
  | 'passwordTooShort'
  | 'passwordTooLong'
  | 'nameRequired'
  | 'nameTooLong'
  /** Server only: Supabase rejected it (too common, or found in a breach). */
  | 'passwordWeak'
  /** Server only: the new password equals the current one. */
  | 'passwordSame';

/** Values interpolated into each validation message. */
export const VALIDATION_PARAMS: Record<ValidationCode, Record<string, number>> = {
  emailRequired: {},
  emailInvalid: {},
  passwordRequired: {},
  passwordTooShort: { min: PASSWORD_MIN },
  passwordTooLong: { max: PASSWORD_MAX_BYTES },
  nameRequired: {},
  nameTooLong: { max: NAME_MAX },
  passwordWeak: {},
  passwordSame: {},
};

const code = (c: ValidationCode) => ({ error: c });

const utf8Length = (value: string) => new TextEncoder().encode(value).length;

export const emailSchema = z
  .string()
  .trim()
  .min(1, code('emailRequired'))
  .max(254, code('emailInvalid'))
  .pipe(z.email(code('emailInvalid')));

const newPasswordSchema = z
  .string()
  .min(1, code('passwordRequired'))
  .min(PASSWORD_MIN, code('passwordTooShort'))
  .refine((value) => utf8Length(value) <= PASSWORD_MAX_BYTES, code('passwordTooLong'));

export const signInSchema = z.object({
  email: emailSchema,
  // Empty means "email me a sign-in link" (A7 offers both). Existing
  // passwords are not re-checked for length; only the bcrypt limit applies.
  password: z
    .string()
    .refine((value) => utf8Length(value) <= PASSWORD_MAX_BYTES, code('passwordTooLong')),
});

export const registerSchema = z.object({
  name: z.string().trim().min(1, code('nameRequired')).max(NAME_MAX, code('nameTooLong')),
  email: emailSchema,
  password: newPasswordSchema,
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const updatePasswordSchema = z.object({
  password: newPasswordSchema,
});

/** IANA zone from the browser, e.g. "Asia/Tashkent". The database re-checks it. */
export const timezoneSchema = z
  .string()
  .max(64)
  .regex(/^[A-Za-z][A-Za-z0-9_+\-]*(\/[A-Za-z0-9_+\-]+)*$/)
  .optional()
  .catch(undefined);

export type SignInValues = z.input<typeof signInSchema>;
export type RegisterValues = z.input<typeof registerSchema>;
export type ForgotPasswordValues = z.input<typeof forgotPasswordSchema>;
export type UpdatePasswordValues = z.input<typeof updatePasswordSchema>;

const CODES = new Set<string>(Object.keys(VALIDATION_PARAMS));

/** Narrows a Zod issue message to a known validation code, or `undefined`. */
export function toValidationCode(message: string | undefined): ValidationCode | undefined {
  return message && CODES.has(message) ? (message as ValidationCode) : undefined;
}
