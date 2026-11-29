import { ApiError } from '../../lib/api';

/** Plain-language messages for sign-in errors; falls back to the server's own message. */
export function authErrorMessage(error: unknown): string {
  if (!(error instanceof ApiError)) return 'Something went wrong. Please try again.';
  switch (error.code) {
    case 'INVALID_CREDENTIALS':
      return 'That email and password do not match. Please try again.';
    case 'ACCOUNT_LOCKED':
      return 'Too many attempts. Your account is locked for 15 minutes.';
    case 'RATE_LIMITED':
      return 'Too many attempts from this device. Please wait a minute and try again.';
    case 'INVALID_CODE':
      return error.message;
    case 'UNAUTHENTICATED':
      return 'Your sign-in expired. Please sign in again.';
    case 'NETWORK_ERROR':
      return error.message;
    default:
      return error.message;
  }
}

/** Field-level message for `path` from a validation error, if any. */
export function fieldErrorFor(error: unknown, path: string): string | undefined {
  if (!(error instanceof ApiError)) return undefined;
  return error.fieldErrors.find((f) => f.path?.replace(/^\//, '') === path)?.message;
}
