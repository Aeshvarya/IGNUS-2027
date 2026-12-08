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

/* ------------------------------------------------------------------ */
/* TEMPORARY: the old page-facing calls, mapped onto the real API so the current pages keep building
 * and working until they move to the functions above (accounts-pages PR). Do not use in new code. */
import { errorMessage as toMessage } from './errors';
import { login as apiLogin, register as apiRegister, createProfile as apiCreateProfile, getProfile as apiGetProfile, googleLoginHref, toCreateProfileBody } from './accounts';
import { deregister as apiDeregister } from './events';
import { loadUser as apiLoadUser } from './session';

export type SubmitResult = { ok: true; data?: unknown } | { ok: false; error: string };
export type AccountAction = 'login' | 'signup' | 'profile';

/** @deprecated Use googleLoginHref(). */
export const googleAuthHref = googleLoginHref;

/** @deprecated Use login(), register() or createProfile(). */
export async function submitAccount(action: AccountAction, body: Record<string, unknown> | FormData): Promise<SubmitResult> {
  const f: Record<string, string> = {};
  const entries = body instanceof FormData ? [...body] : Object.entries(body);
  for (const [k, v] of entries) if (typeof v === 'string') f[k] = v;
  try {
    const data = action === 'login' ? await apiLogin({ email: f.email ?? '', password: f.password ?? '' })
      : action === 'signup' ? await apiRegister({ email: f.email ?? '', password: f.password ?? '', first_name: f.firstName ?? '', last_name: f.lastName ?? '' })
      : await apiCreateProfile(toCreateProfileBody({ city: '', state: '', phone: '', college: '', ...f }));
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: toMessage(e, action) };
  }
}

export type Me = {
  firstName: string; lastName: string; igId: string; college?: string; avatar?: string;
  pass: null; events: never[];
};

/** @deprecated Use loadUser() + getProfile() + getCategories(). Pass and events are not filled here. */
export async function getMe(): Promise<Me | null> {
  try {
    const user = await apiLoadUser({ force: true });
    if (!user) return null;
    const p = user.profile_complete ? await apiGetProfile().catch(() => null) : null;
    return { firstName: user.first_name, lastName: user.last_name, igId: p?.registration_code ?? '', college: p?.college ?? '', pass: null, events: [] };
  } catch {
    return null;
  }
}

/** @deprecated Use deregister(eventName). */
export async function withdrawEvent(eventName: string): Promise<SubmitResult> {
  try {
    await apiDeregister(eventName);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: toMessage(e, 'withdraw') };
  }
}
