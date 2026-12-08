import { hasBackend, onSignedOut, ApiError } from './client';
import { getUser, logout as apiLogout } from './accounts';
import type { User } from './types';

/**
 * Who is signed in, shared by the header and the account pages.
 *
 * The backend sets readable hint cookies next to the HttpOnly session: LoggedIn, isProfileComplete,
 * ignusID, isGoogle, isCA. They are hints for display only; user-details decides the real state.
 * Without the LoggedIn hint we skip the network entirely, so anonymous visitors never trigger a 401.
 */

export function hintCookie(name: string): string | null {
  if (typeof document === 'undefined') return null;
  const m = document.cookie.match(new RegExp(`(?:^|;\\s*)${name}=([^;]*)`));
  return m ? decodeURIComponent(m[1]) : null;
}

export const hasSessionHint = () => hasBackend && hintCookie('LoggedIn') === 'true';

type Listener = (user: User | null) => void;
const listeners = new Set<Listener>();
let current: User | null | undefined; // undefined = not checked yet
let pending: Promise<User | null> | null = null;

function set(user: User | null) {
  current = user;
  listeners.forEach((fn) => fn(user));
}

export function onUserChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export const cachedUser = () => current;

/**
 * The signed-in user, or null when signed out. Throws ApiError when the server cannot be reached,
 * so pages can show "unavailable" instead of pretending the visitor is signed out.
 */
export function loadUser({ force = false } = {}): Promise<User | null> {
  if (!hasSessionHint()) { if (current !== null) set(null); return Promise.resolve(null); }
  if (!force && current !== undefined) return Promise.resolve(current);
  if (!pending) {
    pending = getUser()
      .then((u) => { set(u); return u; })
      .catch((e) => {
        if (e instanceof ApiError && e.status === 401) { set(null); return null; }
        throw e;
      })
      .finally(() => { pending = null; });
  }
  return pending;
}

/** After login / register / profile changes: store the fresh user without another request. */
export function setUser(user: User | null) { set(user); }

/** Signs out on the server, then forgets everything participant-specific in this tab. */
export async function signOut(): Promise<void> {
  try { await apiLogout(); } finally { set(null); }
}

onSignedOut(() => set(null));
