import assert from 'node:assert/strict';
import test from 'node:test';
import { proxy } from '../api/ignus-proxy.js';

const settings = { origin: 'https://api.example.com', secret: 'server-only-secret-for-this-test-0000' };
const browser = 'https://ignus.example.com';
const headers = { 'x-vercel-forwarded-for': '192.0.2.10' };

test('Google callback redirects preserve the location and every cookie', async () => {
  const cookies = [
    'access=example-access; Path=/; Secure; HttpOnly',
    'refresh=example-refresh; Path=/; Secure; HttpOnly',
  ];
  const response = await proxy(new Request(browser + '/api/ignus-proxy?__ignus_route=api/accounts/login/google/callback/&code=abc&state=xyz', { headers }), {
    ...settings,
    fetchUpstream: async (url, init) => {
      assert.equal(url.href, settings.origin + '/api/accounts/login/google/callback/?code=abc&state=xyz');
      assert.equal(init.redirect, 'manual');
      const outgoing = new Headers({ location: browser + '/me/' });
      cookies.forEach((cookie) => outgoing.append('set-cookie', cookie));
      return new Response(null, { status: 303, headers: outgoing });
    },
  });
  assert.equal(response.status, 303);
  assert.equal(response.headers.get('location'), browser + '/me/');
  assert.deepEqual(response.headers.getSetCookie(), cookies);
  assert.equal(response.headers.get('Cache-Control'), 'private, no-store');
});

test('Google sign-in sends the browser to Google with distinct OAuth cookies', async () => {
  const response = await proxy(new Request(browser + '/backend/api/accounts/login/google/', { headers }), {
    ...settings,
    fetchUpstream: async (url, init) => {
      assert.equal(url.pathname, '/api/accounts/login/google/');
      assert.equal(init.redirect, 'manual');
      const outgoing = new Headers({ location: 'https://accounts.google.com/o/oauth2/v2/auth' });
      outgoing.append('Set-Cookie', '__Host-ignus_oauth_state=state; Path=/; Secure; HttpOnly');
      outgoing.append('Set-Cookie', '__Host-ignus_oauth_pkce=challenge; Path=/; Secure; HttpOnly');
      return new Response(null, { status: 307, headers: outgoing });
    },
  });
  assert.equal(response.status, 307);
  assert.equal(response.headers.get('location'), 'https://accounts.google.com/o/oauth2/v2/auth');
  assert.equal(response.headers.getSetCookie().length, 2);
});

test('proxy preserves raw uploads and replaces browser-supplied trust headers', async () => {
  const body = new Uint8Array([0, 15, 255]);
  const request = new Request(browser + '/backend/api/accounts/user-documents/', {
    method: 'POST', body,
    headers: {
      ...headers, origin: browser, 'content-type': 'multipart/form-data; boundary=abc',
      cookie: 'access=example', 'x-proxy-secret': 'injected', 'x-ignus-client-ip': '192.0.2.20',
      'x-forwarded-for': '192.0.2.30', 'x-api-key': 'unexpected',
    },
  });
  const response = await proxy(request, {
    ...settings,
    fetchUpstream: async (url, init) => {
      assert.equal(url.pathname, '/api/accounts/user-documents/');
      assert.deepEqual(new Uint8Array(init.body), body);
      assert.equal(init.headers.get('x-proxy-secret'), settings.secret);
      assert.equal(init.headers.get('x-ignus-client-ip'), '192.0.2.10');
      assert.equal(init.headers.get('x-forwarded-for'), null);
      assert.equal(init.headers.get('x-api-key'), null);
      assert.equal(init.headers.get('cookie'), 'access=example');
      assert.equal(init.headers.get('content-type'), 'multipart/form-data; boundary=abc');
      return new Response(null, { status: 204 });
    },
  });
  assert.equal(response.status, 204);
});

test('staff, ERP and unsupported methods stop at the proxy', async () => {
  for (const [method, path] of [
    ['GET', '/admin/'], ['GET', '/docs/index.html'], ['GET', '/api/admin/me'],
    ['POST', '/api/external/payments/test/result'], ['GET', '/api/accounts/pre-register/'],
    ['POST', '/api/accounts/login/google/'], ['GET', '/events/list/foo%2fbar/'],
  ]) {
    const response = await proxy(new Request(browser + '/backend' + path, { method, headers }), {
      ...settings, fetchUpstream: () => assert.fail('unexpected upstream request'),
    });
    assert.equal(response.status, 404, path);
  }
});
