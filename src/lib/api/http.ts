/**
 * One HTTP helper for the IGNUS participant API.
 *
 * The browser calls the backend directly at PUBLIC_API_BASE_URL (e.g. http://localhost:8000).
 * The backend allows this site's origin through CORS (its ALLOWED_ORIGINS), and session calls
 * send the HttpOnly session cookies with `credentials: 'include'`.
 *
 * Paths are written exactly as the backend routes them, trailing slash included: request('/events/schedule/').
 */

export const API_BASE: string = (import.meta.env.PUBLIC_API_BASE_URL || '').replace(/\/$/, '');

export type ApiOk<T> = { ok: true; status: number; data: T };
export type ApiErr = {
  ok: false;
  /** 0 = no usable response (network, CORS or timeout). */
  status: number;
  /** Backend error code, e.g. VALIDATION_ERROR, CA_EXISTS. Empty when the body had none. */
  code: string;
  /** Text that can be shown to the participant. */
  message: string;
};
export type ApiResult<T> = ApiOk<T> | ApiErr;

type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** JSON body, or FormData for file uploads. Omit for reads and bodyless actions. */
  body?: unknown;
  /** Send the session cookies (account traffic, personalised reads, protected calls). */
  session?: boolean;
  /** A cold backend can take a while to answer. */
  timeoutMs?: number;
  cache?: RequestCache;
  /** Called once if no response has arrived after SLOW_MS: show a "waking up the servers" note. */
  onSlow?: () => void;
};

/** After this long without a response, the backend is probably cold-starting. */
export const SLOW_MS = 6000;
/** What pages show while a cold start is in progress. */
export const WAKING_MESSAGE = 'Waking up the IGNUS servers. The first load after a quiet spell can take up to a minute.';

const STATUS_TEXT: Record<number, string> = {
  400: 'Some details need fixing. Check the form and try again.',
  401: 'Please sign in first.',
  402: 'This needs a pass or a payment first.',
  403: 'You are not eligible for this.',
  404: 'Not found.',
  406: 'You are already registered.',
  409: 'That conflicts with something already saved.',
  413: 'That file is too large.',
};

/** Backend texts too generic to be worth showing over STATUS_TEXT. */
const GENERIC_ERRORS = new Set(['invalid request body', 'request fields failed validation', 'internal error', 'record not found']);

/** Routes that must not trigger a token refresh when they answer 401. */
const NO_REFRESH = ['/api/accounts/refresh/', '/api/accounts/login/', '/api/accounts/register/', '/api/accounts/logout/', '/api/accounts/reset-password/'];

let refreshing: Promise<boolean> | null = null;

/**
 * Rotates the session once; concurrent 401s share the same refresh.
 * keepalive lets the request finish, and the rotated cookies be stored, even if the page navigates
 * away meanwhile: otherwise the next page would send the already-rotated token, which the backend
 * treats as theft and answers by ending the session.
 */
function refreshSession(): Promise<boolean> {
  refreshing ??= fetch(`${API_BASE}/api/accounts/refresh/`, { method: 'POST', credentials: 'include', keepalive: true, headers: { Accept: 'application/json' } })
    .then((r) => r.ok)
    .catch(() => false)
    .finally(() => { refreshing = null; });
  return refreshing;
}

async function send(path: string, opts: Options): Promise<Response | null> {
  const { method = 'GET', body, session = false, timeoutMs = 90000, onSlow, cache } = opts;
  const headers: Record<string, string> = { Accept: 'application/json' };
  const isForm = typeof FormData !== 'undefined' && body instanceof FormData;
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  const slow = onSlow ? setTimeout(onSlow, SLOW_MS) : 0;
  try {
    return await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : isForm ? (body as FormData) : JSON.stringify(body),
      credentials: session ? 'include' : 'omit',
      cache,
      signal: ctrl.signal,
    });
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
    clearTimeout(slow);
  }
}

export async function request<T>(path: string, opts: Options = {}): Promise<ApiResult<T>> {
  if (!API_BASE) return { ok: false, status: 0, code: 'NO_BACKEND', message: 'The IGNUS servers are not connected yet (PUBLIC_API_BASE_URL is not set).' };
  let res = await send(path, opts);
  // An expired access token: refresh once, then retry the original call.
  if (res?.status === 401 && opts.session && !NO_REFRESH.includes(path) && (await refreshSession())) {
    res = await send(path, opts);
  }
  if (!res) return { ok: false, status: 0, code: '', message: 'Could not reach the IGNUS servers. Check your connection and try again.' };

  if (res.status === 204) return { ok: true, status: 204, data: undefined as T };
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json().catch(() => undefined) : undefined;

  if (res.ok) {
    // A host error page can come back as 200 HTML: treat it as unavailable.
    if (!isJson) return { ok: false, status: 0, code: '', message: 'The IGNUS servers sent an unexpected reply. Try again in a minute.' };
    return { ok: true, status: res.status, data: data as T };
  }
  const code = typeof data?.code === 'string' ? data.code : '';
  const backendText = typeof data?.error === 'string' ? data.error.trim() : '';
  let message: string;
  if (res.status >= 500 && res.status !== 503) message = 'The IGNUS servers are having trouble. Try again in a minute.';
  else if (backendText && !GENERIC_ERRORS.has(backendText.toLowerCase())) message = backendText.charAt(0).toUpperCase() + backendText.slice(1) + (/[.!?]$/.test(backendText) ? '' : '.');
  else message = STATUS_TEXT[res.status] || `Something went wrong (${res.status}).`;
  return { ok: false, status: res.status, code, message };
}
