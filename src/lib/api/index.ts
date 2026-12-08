/**
 * The backend seam.
 *
 * This repo is frontend-only. Every place the site would talk to a backend (registration,
 * passes, login, live data) goes through this module, so the backend team can map their
 * API here without touching pages or components.
 *
 * Today: everything is static and links out. Set PUBLIC_API_BASE_URL (and the link env vars
 * below) at build time to change targets without code changes.
 */

const env = import.meta.env;

/** Base URL of the future IGNUS backend, e.g. https://api.ignus.example. Empty = no backend. */
export const API_BASE_URL: string = (env.PUBLIC_API_BASE_URL ?? '').replace(/\/$/, '');
export const hasBackend = API_BASE_URL.length > 0;

/** External links used until (or instead of) backend routes. */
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
 * Where the "Register" button for an event (or the fest, if no event is given) should go.
 * Priority: event's own link → backend route → global register link → null (button shows "Opening soon").
 */
export function registerHref(event?: Registrable): string | null {
  if (event?.registerUrl) return event.registerUrl;
  if (hasBackend) return event?.slug ? `${API_BASE_URL}/events/${event.slug}/register` : `${API_BASE_URL}/register`;
  return LINKS.register || null;
}

/** Where pass purchases go. Same priority rules as registerHref. */
export function passHref(pass?: { id?: string; url?: string | null }): string | null {
  if (pass?.url) return pass.url;
  if (hasBackend) return pass?.id ? `${API_BASE_URL}/passes/${pass.id}` : `${API_BASE_URL}/passes`;
  return LINKS.passes || null;
}

/**
 * Typed JSON fetch for the backend, for client-side use later (e.g. live seat counts).
 * Not used yet. Kept here so all network calls share one place for base URL, errors and timeouts.
 */
export async function api<T>(path: string, init: RequestInit & { timeoutMs?: number } = {}): Promise<T> {
  if (!hasBackend) throw new Error('No backend configured (PUBLIC_API_BASE_URL is empty).');
  const { timeoutMs = 8000, ...rest } = init;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`, {
      ...rest,
      signal: ctrl.signal,
      headers: { Accept: 'application/json', ...(rest.headers || {}) },
    });
    if (!res.ok) throw new Error(`API ${res.status} on ${path}`);
    return (await res.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/* ------------------------------------------------------------------ */
/* Accounts: login, sign-up, player profile (pages /login, /signup, /profile)
 *
 * Backend contract (to implement on the IGNUS backend; all JSON unless noted, cookies sent):
 *   POST {API}/auth/login     { email, password }                         → 200 | 4xx { message }
 *   POST {API}/auth/signup    { firstName, lastName, email, password }    → 200 | 4xx { message }
 *   GET  {API}/auth/google    browser redirect to Google OAuth, back to the site afterwards
 *   POST {API}/me/profile     multipart/form-data: phone, gender, college, year, referralCode,
 *                             govtId (file), collegeId (file)             → 200 | 4xx { message }
 * Until PUBLIC_API_BASE_URL is set, the forms validate locally and then say accounts open soon.
 */
export type SubmitResult = { ok: true; data?: unknown } | { ok: false; error: string };
export type AccountAction = 'login' | 'signup' | 'profile';
const ACCOUNT_PATHS: Record<AccountAction, string> = { login: '/auth/login', signup: '/auth/signup', profile: '/me/profile' };
export const ACCOUNTS_CLOSED_MESSAGE = 'Accounts open soon. Registration goes live when the IGNUS servers are connected.';

export function googleAuthHref(): string | null {
  return hasBackend ? `${API_BASE_URL}/auth/google` : null;
}

export async function submitAccount(action: AccountAction, body: Record<string, unknown> | FormData): Promise<SubmitResult> {
  if (!hasBackend) return { ok: false, error: ACCOUNTS_CLOSED_MESSAGE };
  const isForm = body instanceof FormData;
  try {
    const res = await fetch(`${API_BASE_URL}${ACCOUNT_PATHS[action]}`, {
      method: 'POST',
      credentials: 'include',
      headers: isForm ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: isForm ? body : JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) return { ok: false, error: (data && typeof data.message === 'string' && data.message) || `Something went wrong (${res.status}). Try again.` };
    return { ok: true, data };
  } catch {
    return { ok: false, error: 'Could not reach the IGNUS servers. Check your connection and try again.' };
  }
}
