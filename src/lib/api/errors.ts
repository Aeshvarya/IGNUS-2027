import { ApiError } from './client';

/**
 * Turns an API failure into a sentence a participant can act on.
 * Branch on status + code (the handoff's advice), with a readable fallback.
 * Codes seen on staging: VALIDATION_ERROR, REGISTRATION_FAILED, LOGIN_FAILED, NO_TOKEN, NOT_FOUND,
 * INVALID_STATE, INVALID_REFERRAL, PROFILE_EXISTS, PROFILE_REQUIRED, PASS_REQUIRED, PAYMENT_REQUIRED,
 * ALREADY_REGISTERED.
 */
const BY_CODE: Record<string, string> = {
  INVALID_STATE: 'That state is not supported yet. Pick another, or contact the IGNUS team.',
  INVALID_REFERRAL: 'That referral code does not belong to a campus ambassador. Check it or leave it empty.',
  PROFILE_EXISTS: 'Your profile is already set up.',
  PROFILE_REQUIRED: 'Finish your player profile first.',
  PASS_REQUIRED: 'You need a pass for this.',
  PAYMENT_REQUIRED: 'Your pass payment is not confirmed yet.',
  ALREADY_REGISTERED: 'You are already registered for this.',
  NO_TOKEN: 'Please sign in again.',
};

export type ErrorContext = 'login' | 'signup' | 'profile' | 'update' | 'load' | 'withdraw' | 'logout' | 'delete';

export const ACCOUNTS_CLOSED_MESSAGE = 'Accounts open soon. Registration goes live when the IGNUS servers are connected.';

export function errorMessage(err: unknown, ctx: ErrorContext): string {
  if (!(err instanceof ApiError)) return 'Something went wrong. Try again.';
  if (err.kind === 'no-backend') return ACCOUNTS_CLOSED_MESSAGE;
  if (err.kind === 'timeout') return 'The IGNUS servers are taking too long. Wait a moment and try again.';
  if (err.kind === 'unavailable') return 'Could not reach the IGNUS servers. Check your connection and try again.';

  if (err.code === 'LOGIN_FAILED') {
    return err.status === 400 ? 'This account uses Google sign-in. Use "Continue with Google".' : 'Wrong email or password.';
  }
  if (ctx === 'signup' && (err.code === 'REGISTRATION_FAILED' || err.status === 409)) {
    return /exist/i.test(err.message) ? 'An account with this email already exists. Sign in instead.' : 'Could not create the account. Check the details and try again.';
  }
  if (BY_CODE[err.code]) return BY_CODE[err.code];
  if (err.code === 'VALIDATION_ERROR' || err.status === 400) return 'Some details were not accepted. Check the highlighted fields and try again.';

  switch (err.status) {
    case 401: return 'Your session has ended. Please sign in again.';
    case 402: return 'You need a paid pass for this.';
    case 403: return 'You are not allowed to do this with your account.';
    case 404: return ctx === 'load' ? 'Not found.' : 'That is no longer available.';
    case 406: return BY_CODE.ALREADY_REGISTERED;
    case 409: return 'That conflicts with your current account state. Reload and try again.';
    default: return err.status >= 500 ? 'The IGNUS servers hit a problem. Try again in a minute.' : 'Something went wrong. Try again.';
  }
}
