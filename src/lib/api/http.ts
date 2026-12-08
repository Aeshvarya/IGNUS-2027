/**
 * One HTTP helper for the IGNUS participant API (contract: the Frontend API handoff).
 *
 * The browser talks to the backend through the same-origin proxy at /backend (vercel.json in
 * production, astro.config.mjs in dev), so the HttpOnly session cookies are first-party.
 * PUBLIC_API_BASE_URL overrides the base, e.g. for a staging backend with CORS set up.
 *
 * Paths are written exactly as in the contract, trailing slash included: request('/events/schedule/').
 */

export const API_BASE: string = (import.meta.env.PUBLIC_API_BASE_URL || '/backend').replace(/\/$/, '');

export type ApiOk<T> = { ok: true; status: number; data: T };
export type ApiErr = {
  ok: false;
  /** 0 = no usable response (network, proxy or timeout). */
  status: number;
  /** Backend error code, e.g. VALIDATION_ERROR, CA_EXISTS. Empty when the body had none. */
  code: string;
  /** Text that can be shown to the participant. */
  message: string;
};
export type ApiResult<T> = ApiOk<T> | ApiErr;

type Options = {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  /** JSON body. Omit for reads and bodyless actions. */
  body?: unknown;
  /** Send the session cookies (account traffic, personalised reads, protected calls). */
  session?: boolean;
  timeoutMs?: number;
};

const STATUS_TEXT: Record<number, string> = {
  400: 'Some details need fixing. Check the form and try again.',
  401: 'Please sign in first.',
  402: 'This needs a pass or a payment first.',
  403: 'You are not eligible for this.',
  404: 'Not found.',
  406: 'You are already registered.',
  409: 'That conflicts with something already saved.',
};

export async function request<T>(path: string, opts: Options = {}): Promise<ApiResult<T>> {
  const { method = 'GET', body, session = false, timeoutMs = 15000 } = opts;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      credentials: session ? 'include' : 'same-origin',
      signal: ctrl.signal,
    });
  } catch {
    return { ok: false, status: 0, code: '', message: 'Could not reach the IGNUS servers. Check your connection and try again.' };
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 204) return { ok: true, status: 204, data: undefined as T };
  const isJson = (res.headers.get('content-type') || '').includes('application/json');
  const data = isJson ? await res.json().catch(() => undefined) : undefined;

  if (res.ok) {
    // A proxy or host error page can come back as 200 HTML: treat it as unavailable.
    if (!isJson) return { ok: false, status: 0, code: '', message: 'The IGNUS servers sent an unexpected reply. Try again in a minute.' };
    return { ok: true, status: res.status, data: data as T };
  }
  const code = typeof data?.code === 'string' ? data.code : '';
  const message = res.status >= 500 || !isJson
    ? 'The IGNUS servers are having trouble. Try again in a minute.'
    : STATUS_TEXT[res.status] || `Something went wrong (${res.status}).`;
  return { ok: false, status: res.status, code, message };
}
