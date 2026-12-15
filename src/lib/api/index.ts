/**
 * Site links that may point outside the site (registration, passes, rulebook, CA forms).
 *
 * Backend calls live in ./http.ts (the fetch helper), ./accounts.ts (sign-up, sign-in, profile, /me)
 * and ./commerce.ts (passes, payments, events, teams, directories). Set the PUBLIC_* link env vars
 * at build time to change targets without code changes.
 */

const env = import.meta.env;

/** External links used instead of site routes, when set. */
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
 * Priority: event's own link → the event's page (registration happens there) → global register link → sign-up.
 */
export function registerHref(event?: Registrable): string {
  if (event?.registerUrl) return event.registerUrl;
  if (event?.slug) return `/events/${event.slug}/`;
  return LINKS.register || '/signup/';
}

/** Where pass purchases go: the pass's own link, the global passes link, or the passes page. */
export function passHref(pass?: { url?: string | null }): string {
  return pass?.url || LINKS.passes || '/passes/';
}
