import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * The API client against a fake fetch: URLs, headers, 204, error parsing and the shared refresh.
 * API_BASE_URL is read when the module loads, so each test stubs the env and imports a fresh copy.
 */

type Call = { url: string; init: RequestInit };
let calls: Call[];
let replies: Array<() => Response | Promise<Response>>;

const json = (status: number, body: unknown) => () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
const empty = (status: number) => () => new Response(null, { status });

async function load(base = '/backend') {
  vi.stubEnv('PUBLIC_API_BASE_URL', base);
  vi.resetModules();
  return import('../../src/lib/api/client');
}

beforeEach(() => {
  calls = [];
  replies = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = replies.shift();
    if (!next) throw new Error(`unexpected request to ${url}`);
    return next();
  }));
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

describe('request()', () => {
  it('keeps the trailing slash and sends cookies with JSON headers', async () => {
    const { request } = await load('/backend/');
    replies.push(json(200, { ok: 1 }));
    await request('api/accounts/login/', { method: 'POST', body: { email: 'a@b.co', password: 'x' } });
    expect(calls[0].url).toBe('/backend/api/accounts/login/');
    expect(calls[0].init.credentials).toBe('include');
    expect(calls[0].init.headers).toEqual({ Accept: 'application/json', 'Content-Type': 'application/json' });
    expect(calls[0].init.body).toBe('{"email":"a@b.co","password":"x"}');
  });

  it('sends no body and no content-type on a read', async () => {
    const { request } = await load();
    replies.push(json(200, []));
    await request('events/list/dance/');
    expect(calls[0].init.headers).toEqual({ Accept: 'application/json' });
    expect(calls[0].init.body).toBeUndefined();
  });

  it('adds query parameters', async () => {
    const { request } = await load();
    replies.push(json(200, {}));
    await request('events/team-details/', { query: { team_id: 'IG-AVE-1234-DNC' } });
    expect(calls[0].url).toBe('/backend/events/team-details/?team_id=IG-AVE-1234-DNC');
  });

  it('returns null for 204 without parsing', async () => {
    const { request } = await load();
    replies.push(empty(204));
    await expect(request('api/accounts/update-profile/', { method: 'PATCH', body: { city: 'Jaipur' } })).resolves.toBeNull();
  });

  it('parses {code, error} into ApiError', async () => {
    const { request, ApiError } = await load();
    replies.push(json(400, { code: 'INVALID_STATE', error: 'unsupported state code' }));
    const err = await request('api/accounts/user-profile/', { method: 'POST', body: {} }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err).toMatchObject({ kind: 'http', status: 400, code: 'INVALID_STATE', message: 'unsupported state code' });
  });

  it('handles an error with an empty body', async () => {
    const { request } = await load();
    replies.push(empty(500));
    await expect(request('events/list/', {})).rejects.toMatchObject({ status: 500, code: '' });
  });

  it('reports a network failure as unavailable and does not resend', async () => {
    const { request } = await load();
    replies.push(() => { throw new TypeError('Failed to fetch'); });
    await expect(request('events/register/', { method: 'POST', body: { event_name: 'X' } })).rejects.toMatchObject({ kind: 'unavailable' });
    expect(calls).toHaveLength(1);
  });

  it('reports a non-JSON success (proxy error page) as unavailable', async () => {
    const { request } = await load();
    replies.push(() => new Response('<html>Bad gateway</html>', { status: 200 }));
    await expect(request('api/accounts/user-details/')).rejects.toMatchObject({ kind: 'unavailable' });
  });

  it('throws no-backend without calling fetch when the base is empty', async () => {
    const { request } = await load('');
    await expect(request('api/accounts/user-details/')).rejects.toMatchObject({ kind: 'no-backend' });
    expect(calls).toHaveLength(0);
  });
});

describe('401 → refresh → retry once', () => {
  it('refreshes once and retries the call', async () => {
    const { request } = await load();
    replies.push(json(401, { code: 'NO_TOKEN' }), json(200, { refreshed: true }), json(200, { id: 1 }));
    await expect(request('api/accounts/user-details/')).resolves.toEqual({ id: 1 });
    expect(calls.map((c) => c.url)).toEqual(['/backend/api/accounts/user-details/', '/backend/api/accounts/refresh/', '/backend/api/accounts/user-details/']);
    expect(calls[1].init.method).toBe('POST');
  });

  it('shares one refresh between parallel 401s', async () => {
    const { request } = await load();
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    // two calls fail, the single refresh waits on the gate, then both retries succeed
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      if (url.endsWith('/refresh/')) { await gate; return json(200, { refreshed: true })(); }
      const attempts = calls.filter((c) => c.url === url).length;
      return attempts <= 1 ? json(401, { code: 'NO_TOKEN' })() : json(200, { url })();
    }));
    const a = request('events/list/dance/');
    const b = request('events/list/music/');
    await new Promise((r) => setTimeout(r, 0));
    release();
    await expect(Promise.all([a, b])).resolves.toHaveLength(2);
    expect(calls.filter((c) => c.url.endsWith('/refresh/'))).toHaveLength(1);
  });

  it('gives up after one retry and tells listeners the session is gone', async () => {
    const { request, onSignedOut } = await load();
    const gone = vi.fn();
    onSignedOut(gone);
    replies.push(json(401, {}), json(401, { code: 'NO_TOKEN' }));
    await expect(request('api/accounts/user-details/')).rejects.toMatchObject({ status: 401 });
    expect(gone).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(2); // the call + the failed refresh, no retry
  });

  it('never refreshes for login, register or refresh', async () => {
    const { request } = await load();
    replies.push(json(401, { code: 'LOGIN_FAILED', error: 'invalid email or password' }));
    await expect(request('api/accounts/login/', { method: 'POST', body: {}, refreshOn401: false })).rejects.toMatchObject({ code: 'LOGIN_FAILED' });
    expect(calls).toHaveLength(1);
  });
});
