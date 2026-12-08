/**
 * The one place the site talks to the IGNUS backend over HTTP.
 *
 * Contract (IGNUS27 Frontend API handoff):
 * - Paths are relative to PUBLIC_API_BASE_URL and keep their trailing slash.
 * - Cookies carry the session (credentials: 'include'); the browser never sees a token.
 * - Errors look like {"code": "...", "error": "..."}; some have only a code or an empty body.
 * - 204 means success with no body.
 * - A 401 on a protected call: one shared POST api/accounts/refresh/, then retry the call once.
 *   Login, register and refresh themselves never trigger a refresh.
 * - Never resend a request after a network failure (the server may have done it already).
 *
 * The browser reaches the API through a same-origin prefix (e.g. /backend, proxied by Vite in dev and
 * by Vercel in production) because the backend sends no CORS headers and its cookies are host-only.
 */

const env = import.meta.env;

/** e.g. "/backend" or "https://api.example". Empty = no backend: account features say "opening soon". */
export const API_BASE_URL: string = (env.PUBLIC_API_BASE_URL ?? '').replace(/\/+$/, '');
export const hasBackend = API_BASE_URL.length > 0;

export type ApiErrorKind = 'http' | 'unavailable' | 'timeout' | 'no-backend';

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly kind: ApiErrorKind;
  constructor(kind: ApiErrorKind, status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.kind = kind;
    this.status = status;
    this.code = code;
  }
}

export type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** JSON body. Omit for bodyless calls. */
  body?: unknown;
  /** Query string parameters. */
  query?: Record<string, string>;
  /** false = a 401 is final (login, register, refresh, logout). Default true. */
  refreshOn401?: boolean;
  timeoutMs?: number;
};

const DEFAULT_TIMEOUT = 30_000; // the free Render instance can take a while to wake up

/** Joins base and path without touching the path's trailing slash. */
export function apiUrl(path: string, query?: Record<string, string>): string {
  const p = path.startsWith('/') ? path : `/${path}`;
  const qs = query && Object.keys(query).length ? `?${new URLSearchParams(query)}` : '';
  return `${API_BASE_URL}${p}${qs}`;
}

/** Listeners told when the session is gone for good (refresh failed). */
const signedOutListeners = new Set<() => void>();
export function onSignedOut(fn: () => void): () => void {
  signedOutListeners.add(fn);
  return () => signedOutListeners.delete(fn);
}

let refreshing: Promise<boolean> | null = null;

/** One refresh at a time: every caller that hits a 401 waits on the same request. */
export function refreshSession(): Promise<boolean> {
  if (!refreshing) {
    refreshing = send('api/accounts/refresh/', { method: 'POST', refreshOn401: false })
      .then(() => true, () => false)
      .finally(() => { refreshing = null; });
  }
  return refreshing;
}

async function parseError(res: Response): Promise<ApiError> {
  let code = '';
  let message = '';
  try {
    const data = await res.json();
    if (data && typeof data === 'object') {
      if (typeof data.code === 'string') code = data.code;
      if (typeof data.error === 'string') message = data.error;
      else if (typeof data.message === 'string') message = data.message;
    }
  } catch { /* empty or non-JSON body */ }
  return new ApiError('http', res.status, code, message || `HTTP ${res.status}`);
}

async function send<T>(path: string, opts: RequestOptions): Promise<T> {
  const { method = 'GET', body, query, timeoutMs = DEFAULT_TIMEOUT } = opts;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(apiUrl(path, query), {
      method,
      headers,
      credentials: 'include',
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: ctrl.signal,
    });
  } catch (e) {
    const timedOut = (e as Error)?.name === 'AbortError';
    throw new ApiError(timedOut ? 'timeout' : 'unavailable', 0, '', timedOut ? 'The request timed out.' : 'Could not reach the server.');
  } finally {
    clearTimeout(timer);
  }
  if (!res.ok) throw await parseError(res);
  if (res.status === 204) return null as T;
  const text = await res.text();
  if (!text) return null as T;
  try {
    return JSON.parse(text) as T;
  } catch {
    // a proxy or host error page instead of the API
    throw new ApiError('unavailable', res.status, '', 'The server sent an unexpected response.');
  }
}

/**
 * Calls the API and returns the parsed JSON (null for 204 or an empty body).
 * Throws ApiError. On an auth 401 it refreshes once (shared) and retries once.
 */
export async function request<T = unknown>(path: string, opts: RequestOptions = {}): Promise<T> {
  if (!hasBackend) throw new ApiError('no-backend', 0, '', 'No backend configured.');
  try {
    return await send<T>(path, opts);
  } catch (e) {
    if (!(e instanceof ApiError) || e.status !== 401 || opts.refreshOn401 === false) throw e;
    if (!(await refreshSession())) {
      signedOutListeners.forEach((fn) => fn());
      throw e;
    }
    try {
      return await send<T>(path, { ...opts, refreshOn401: false });
    } catch (e2) {
      if (e2 instanceof ApiError && e2.status === 401) signedOutListeners.forEach((fn) => fn());
      throw e2;
    }
  }
}
