// @ts-check
import { defineConfig } from 'astro/config';
import sitemap from '@astrojs/sitemap';
import { handoffPreview } from './scripts/handoff-preview.mjs';

// Set SITE_URL in the hosting environment to the real domain (used for canonical, OG and sitemap URLs).
const site = process.env.SITE_URL || 'http://localhost:4321';
if (!process.env.SITE_URL && process.argv.includes('build')) {
  console.warn('\n[ignus] SITE_URL is not set: canonical, social-share and sitemap URLs will point at localhost.\n');
}

// The backend sends no CORS headers and sets host-only cookies, so the browser must reach it on the site's
// own origin. In dev, /backend/* is proxied to API_PROXY_TARGET (production: a Vercel rewrite, same prefix).
// Set PUBLIC_API_BASE_URL=/backend in .env (see .env.example) to turn accounts on.
const apiTarget = process.env.API_PROXY_TARGET || 'https://ignus27-ymbc.onrender.com';

export default defineConfig({
  site,
  output: 'static',
  trailingSlash: 'ignore',
  build: {
    format: 'directory',
    inlineStylesheets: 'auto',
  },
  integrations: [sitemap({ filter: (page) => !page.includes('/404') && !page.includes('/me/') })],
  // Static pages are tiny: prefetch on hover so navigation (and the camera flight) starts instantly.
  prefetch: {
    prefetchAll: true,
    defaultStrategy: 'hover',
  },
  devToolbar: { enabled: false },
  vite: {
    plugins: [handoffPreview()],
    server: {
      proxy: {
        '/backend': { target: apiTarget, changeOrigin: true, rewrite: (p) => p.replace(/^\/backend/, '') },
      },
    },
    build: {
      target: 'es2022',
      assetsInlineLimit: 0,
      chunkSizeWarningLimit: 900,
    },
  },
});
