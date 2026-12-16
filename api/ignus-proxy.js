import { isIP } from 'node:net';

const accountRoutes = new Map([
  ['GET', /^\/api\/accounts\/(login\/google(?:\/callback)?|me|user-details|user-profile-details|pass-type|flagship-pass)\/$/],
  ['POST', /^\/api\/accounts\/(register|verify-email|resend-verification|forgot-password|reset-password|login|refresh|logout|clear-cookies|pre-register|coupon-code|user-profile|user-documents)\/$/],
  ['PUT', /^\/api\/accounts\/update-profile\/$/],
  ['PATCH', /^\/api\/accounts\/update-profile\/$/],
  ['DELETE', /^\/api\/accounts\/delete-account\/$/],
]);
const eventRoutes = new Map([
  ['GET', /^\/events\/(schedule|team-details|list(?:\/[\w-]+)?|event-type\/[^/]+)\/$/],
  ['POST', /^\/events\/(register|deregister|team-invitations\/[0-9a-f-]{36})\/$/i],
  ['PUT', /^\/events\/update-team(?:\/remove-member)?\/$/],
  ['PATCH', /^\/events\/update-team(?:\/remove-member)?\/$/],
  ['DELETE', /^\/events\/delete-team\/$/],
]);
const paymentRoutes = new Map([
  ['GET', /^\/payments\/erp\/(contingent|team)\/pending\/$/],
  ['POST', /^\/payments\/(payee\/lookup|erp\/(pass|upgrade|contingent|team|(?:contingent|team)\/IGPAY-[0-9]+\/cancel))\/$/],
]);
const requestHeaders = ['accept', 'authorization', 'content-type', 'cookie', 'origin'];
const responseHeaders = ['content-type', 'location', 'retry-after'];
const noStore = { 'Cache-Control': 'private, no-store', 'Vercel-CDN-Cache-Control': 'no-store' };
const maxBody = 4 * 1024 * 1024 + 64 * 1024;

function failure(status, code, error) {
  return Response.json({ code, error }, { status, headers: noStore });
}

function allowed(method, path) {
  if (method === 'GET' && (path === '/sponsors/' || path === '/core-team/')) return true;
  return [accountRoutes, eventRoutes, paymentRoutes].some((routes) => routes.get(method)?.test(path));
}

export async function proxy(request, { origin, secret, fetchUpstream = fetch }) {
  const url = new URL(request.url);
  const route = url.searchParams.getAll('__ignus_route');
  const path = url.pathname.startsWith('/backend/')
    ? url.pathname.slice('/backend'.length)
    : route.length === 1 ? '/' + route[0] : '';
  if (/[\\?#]/.test(path) || /%(?:2f|5c|2e|25|00)/i.test(path) || !allowed(request.method, path)) {
    return failure(404, 'NOT_FOUND', 'This route is unavailable.');
  }

  let upstream;
  try {
    upstream = new URL(origin);
    if (upstream.protocol !== 'https:' || upstream.pathname !== '/' || upstream.username ||
        upstream.password || upstream.search || upstream.hash || secret?.length < 32 || !secret) {
      throw new Error('invalid backend settings');
    }
  } catch {
    return failure(503, 'BACKEND_UNAVAILABLE', 'The IGNUS service is unavailable. Try again later.');
  }

  const clientIP = request.headers.get('x-vercel-forwarded-for') || '';
  if (!isIP(clientIP)) {
    return failure(503, 'BACKEND_UNAVAILABLE', 'The IGNUS service is unavailable. Try again later.');
  }
  url.searchParams.delete('__ignus_route');
  upstream.pathname = path;
  upstream.search = url.search;

  const headers = new Headers();
  for (const key of requestHeaders) {
    const value = request.headers.get(key);
    if (value !== null) headers.set(key, value);
  }
  headers.set('x-proxy-secret', secret);
  headers.set('x-ignus-client-ip', clientIP);

  try {
    let body;
    if (request.body) {
      const reader = request.body.getReader();
      const chunks = [];
      let size = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBody) {
          await reader.cancel();
          return failure(413, 'REQUEST_TOO_LARGE', 'The request is too large. Choose a file no larger than 4 MiB.');
        }
        chunks.push(value);
      }
      body = Buffer.concat(chunks, size);
    }
    const result = await fetchUpstream(upstream, {
      method: request.method, headers, body, redirect: 'manual', signal: AbortSignal.timeout(25000),
    });
    const outgoing = new Headers(noStore);
    for (const key of responseHeaders) {
      const value = result.headers.get(key);
      if (value !== null) outgoing.set(key, value);
    }
    for (const cookie of result.headers.getSetCookie()) outgoing.append('set-cookie', cookie);
    return new Response(result.body, { status: result.status, headers: outgoing });
  } catch (error) {
    if (error?.name === 'TimeoutError') {
      return failure(504, 'BACKEND_TIMEOUT', 'IGNUS took too long to respond. Check My Profile before retrying a checkout.');
    }
    return failure(502, 'BACKEND_UNAVAILABLE', 'Could not reach IGNUS. Try again shortly.');
  }
}

export default {
  fetch(request) {
    return proxy(request, { origin: process.env.BACKEND_ORIGIN, secret: process.env.PROXY_SECRET });
  },
};
