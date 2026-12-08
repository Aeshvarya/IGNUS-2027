/**
 * The backend seam. Every page and script talks to the IGNUS backend through this module only.
 *
 * Contract: the IGNUS27 Frontend API handoff (participant API) and the staging Swagger spec.
 * Configure with build-time env:
 *   PUBLIC_API_BASE_URL  same-origin prefix that proxies to the backend, e.g. /backend
 *                        (Vite proxy in dev, Vercel rewrite in production). Empty = no backend.
 *   PUBLIC_REGISTER_URL, PUBLIC_PASSES_URL, PUBLIC_RULEBOOK_URL, PUBLIC_CA_URL  external fallback links.
 */

export { API_BASE_URL, hasBackend, ApiError, request, refreshSession, onSignedOut, apiUrl } from './client';
export type { ApiErrorKind, RequestOptions } from './client';
export { errorMessage, ACCOUNTS_CLOSED_MESSAGE } from './errors';
export type { ErrorContext } from './errors';
export * from './accounts';
export * from './events';
export { hintCookie, hasSessionHint, loadUser, setUser, signOut, onUserChange, cachedUser } from './session';
export type * from './types';

const env = import.meta.env;

/** External links used until (or instead of) API flows. */
const LINKS = {
  register: env.PUBLIC_REGISTER_URL || '',
  passes: env.PUBLIC_PASSES_URL || '',
  rulebook: env.PUBLIC_RULEBOOK_URL || '',
  ca: env.PUBLIC_CA_URL || '',
};

/** The IGNUS '27 rulebook (PDF or Drive link). null = "Rulebook releases soon". */
export function rulebookHref(): string | null {
  return LINKS.rulebook || null;
}

/** Campus Ambassador sign-up. null = "Applications open soon". */
export function caHref(): string | null {
  return LINKS.ca || null;
}

export type Registrable = { slug?: string; registerUrl?: string | null };

/**
 * Link for an event's "Register" button: the event's own link → the global register link → null
 * ("Opening soon"). Registering through the API is a POST (events/register/), not a link; that flow
 * replaces these buttons when it lands.
 */
export function registerHref(event?: Registrable): string | null {
  return event?.registerUrl || LINKS.register || null;
}

/** Link for buying a pass: the pass's own link → the global passes link → null. ERP checkout replaces it. */
export function passHref(pass?: { id?: string; url?: string | null }): string | null {
  return pass?.url || LINKS.passes || null;
}
