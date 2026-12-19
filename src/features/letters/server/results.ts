import type { ReadinessIssue } from '../readiness';

/**
 * What every studio action answers. Failures carry a code the studio turns
 * into a translated message; nothing about the cause (SQL, storage paths,
 * stack traces) ever reaches the browser.
 */
export type StudioErrorCode =
  | 'sessionExpired'
  | 'notFound'
  /** The letter changed elsewhere since the studio loaded it. */
  | 'conflict'
  /** Opened by its recipient, or revoked: it can no longer change. */
  | 'frozen'
  | 'invalid'
  | 'rateLimited'
  /** A plan limit (photos, film, pages…). */
  | 'limit'
  /** A required server setting or service is missing. */
  | 'unavailable'
  /** Sealing refused: see `issues`. */
  | 'notReady'
  | 'uploadRejected'
  | 'generic';

export type StudioFailure = {
  ok: false;
  code: StudioErrorCode;
  version?: number;
  issues?: ReadinessIssue[];
};

export type StudioResult<T extends object = object> = ({ ok: true } & T) | StudioFailure;

export function failure(
  code: StudioErrorCode,
  extra: Omit<StudioFailure, 'ok' | 'code'> = {},
): StudioFailure {
  return { ok: false, code, ...extra };
}
