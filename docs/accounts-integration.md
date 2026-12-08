# Accounts, profile and /me: API integration notes

Owner: Tanay. Branches: `feat/api-client` (API client) and `feat/accounts-pages` (pages), from `design/isekai-shift-update`.
Contract: *IGNUS27 Frontend API handoff* + staging Swagger (`https://ignus27-ymbc.onrender.com/docs/index.html`).

## What is in this change

| Area | Files |
|---|---|
| API client (one place for every call) | `src/lib/api/` — `client.ts` (fetch, errors, refresh-and-retry), `errors.ts` (friendly text), `accounts.ts`, `events.ts` (my part), `session.ts` (who is signed in), `types.ts` (backend shapes, snake_case), `index.ts` (public entry) |
| Sign up / log in / Google | `src/runtime/pages/auth.js`, `src/pages/login.astro`, `src/pages/signup.astro` |
| Signed-in header, log out | `src/runtime/account.js`, `src/components/Hud.astro` |
| Profile (create, edit, delete account) | `src/pages/profile.astro`, `src/runtime/pages/profile.js` |
| Dashboard | `src/pages/me.astro`, `src/runtime/pages/me.js`, `src/styles/me.css` |
| Dev proxy | `astro.config.mjs` (`/backend` → staging), `.env.example` |
| Tests | `tests/api/*.test.ts` (Vitest, 21 tests), `npm test` in CI, `/me/?demo` added to the smoke test |

### How the browser reaches the API
Staging sends **no CORS headers**, so the browser cannot call `onrender.com` directly. Every call goes to the
same origin under **`/backend`**:
- dev: Vite proxy in `astro.config.mjs` (copy `.env.example` to `.env`).
- production: **needs a Vercel rewrite** `/backend/:path*` → `https://<api-host>/:path*` (Aesh).
Session cookies are host-only, so they land on our domain through the proxy. With `PUBLIC_API_BASE_URL` empty
(CI, or before the rewrite exists) the pages behave as before and say "Accounts open soon".

### For Aarav (events, teams, checkout)
- Import from `src/lib/api` only; use `request()` from `client.ts` for new endpoints (it handles 401 → refresh → retry once).
- `registerHref(event)` / `passHref(pass)` now return the content's own URL, else `PUBLIC_REGISTER_URL` / `PUBLIC_PASSES_URL`, else `null`. The made-up backend routes are gone.
- The API has no "my teams" endpoint, so /me reads team IDs you save at registration:
  `saveTeamId(ignusId, eventName, teamId)` in `events.ts` (localStorage key `ignus27-teams`). Please call it after a team registration / join.
- `errorMessage(err, ctx)` already maps PASS_REQUIRED, PAYMENT_REQUIRED, ALREADY_REGISTERED, PROFILE_REQUIRED.

## What we need from the backend
1. **State codes**: staging accepts only `"08"`. We ship the Census 2011 codes (`config/site.ts → STATES`); please confirm or send the real list. Same for gender `"T"` (we label it "Transgender").
2. **Google sign-in callback** must come back through the frontend origin (`/backend/api/accounts/login/google/callback/` on localhost and Vercel), otherwise the cookies are set on `onrender.com` and the site never sees the session. Also: where should it redirect after success?
3. **Pass details on the profile read**: tier, amount, payment date, entry lane, accommodation, and the entry QR (or a QR endpoint). /me shows placeholders until these exist.
4. **"My registrations" / "my teams" endpoint**: today /me makes 11 category requests to find `is_registered`, and team IDs only exist on the device that registered.
5. **Year and referral editable** after creation (update-profile has no field for them), and `current_year` in user-profile-details.
6. **Event data on staging**: `day`, `start_time` and team sizes are empty for all 38 events; venues are not in the API at all.
7. **A test account with an admin-assigned pass and a registration**: payments return 501 on staging, so the paid pass and withdraw flows cannot be tested end to end.
8. **Field-level validation errors**: `VALIDATION_ERROR` does not say which field failed. A `field` key would let us mark the right input.
9. Confirm `deregister` semantics: it returns 204 even for an event the user is not registered in.

## Design decisions (and why)
- **Same-origin `/backend` prefix**: no CORS on the API; a prefix also avoids clashes between site pages and API paths.
- **Session hint cookie gates requests**: the user is only fetched when the readable `LoggedIn=true` cookie exists, so anonymous visitors never trigger a 401 (and the smoke test stays clean).
- **One shared refresh**: parallel 401s share a single `refresh/` call, then each request retries once. Login, register and refresh never retry; nothing is resent after a network failure (no double submits).
- **Validation mirrors the API limits** (names ≤150, password 8 chars–72 UTF-8 bytes, phone 10 digits, city ≤50, college ≤128, referral ≤12) because the API rejects without naming the field.
- **Profile edit sends only changed fields**, renamed to the update keys (`name`, `college_name`, `phone_number`) and reads the profile back after saving.
- **ID uploads removed** from /profile: there is no upload endpoint.
- **/me never fakes data** (team rule): real name, Ignus ID, college, paid flag and registrations; pass tier/lane/stay/QR are labelled "Shown once confirmed". The sample QR is drawn only in `/me/?demo`, which is labelled "Demo mode · sample data".
- **Partial failures are visible**: if a category read fails, /me says which and offers Retry instead of claiming "no registrations".
- **Delete account needs typed `DELETE`**: it cannot be undone.

## Test log (8 Dec 2026, dev server + proxy → staging)
Disposable accounts `tanay-test-1/2/3@example.com`, all deleted afterwards (login returns 401).

| # | Check | Result |
|---|---|---|
| 1 | Sign up → header switches to "My profile" → lands on /profile (create mode) | PASS |
| 1a | Phone too short → inline error, no request | PASS |
| 1b | Unsupported state → INVALID_STATE message + State field marked | PASS |
| 1c | Fake referral → INVALID_REFERRAL message + field marked | PASS |
| 1d | Valid profile → Ignus ID shown → /me | PASS |
| 2 | Log out from the menu → cookies cleared, header back to "Register", home | PASS |
| 2a | Wrong password → "Wrong email or password." | PASS |
| 2b | Login with complete profile → /me | PASS |
| 2c | Google-only account (LOGIN_FAILED 400) | NOT TESTED (no Google account on staging; mapping is unit-tested) |
| 3 | Refresh on expired access token | Unit-tested (shared refresh, single retry); staging `refresh/` returns 200. Manual cookie expiry not done (cookies are HttpOnly) |
| 3a | Signed out on /profile → "Log in…" → /login; on /me → sign-in panel | PASS |
| 4 | Edit profile: no change → "Nothing changed."; city + first name → saved and read back; survives logout/login | PASS |
| 5 | /me new user: real name, ID, college, "No pass yet", 0 events, 11 category reads OK | PASS |
| 5a | /me paid pass + one registration + one failing category | PASS with stubbed responses (in-page fetch patch); real data BLOCKED on backend item 7 |
| 6 | Withdraw: two-step confirm → `deregister` 204 → toast → list re-read | PASS against staging (account was not really registered, see item 9) |
| 7 | Delete account: wrong confirm text rejected; `DELETE` → 204, cookies cleared, home; login afterwards 401 | PASS |
| 8 | Phone (375×812): sign up, create profile, /me, delete account; no horizontal overflow | PASS |
| — | `npm test` (21), `npm run build`, `npm run budget` | PASS |
| — | `npm run smoke` (16 pages × desktop/phone: console, overflow, axe), without backend and with the backend proxy | PASS |

Fixed during testing: auth styles overrode the `hidden` attribute on /profile; the /me pass button had an
accessible-name mismatch (axe serious) that showed up once `/me/?demo` was in the smoke test.

## Personal thoughts
- The biggest risk is production wiring, not code: without the Vercel rewrite and the Google callback fix, accounts cannot work on the live site. These should be settled before merging to `main`.
- /me is chatty (13 requests on load). A single "me" endpoint returning profile, pass and registrations would make it faster and remove the team-ID-in-localStorage workaround.
- Payments returning 501 means the paid half of the product is untested end to end; we need a staging pass before the fest.
- The client is small on purpose (no library): fetch + one refresh promise covers what the API needs.
