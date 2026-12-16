/**
 * Design ↔ backend event identities (src/config/event-map.json).
 *
 * The site's event names and slugs come from src/content/lineup.json; the backend knows events by
 * their exact live name and category reference_name. Only confirmed entries may drive registration.
 */
import MAP from '../config/event-map.json';

export type LiveEvent = {
  /** lineup.json card the event belongs to (its page is /events/<card>/). */
  card: string;
  /** Exact event name the API expects in register/deregister and event-type calls. */
  live: string;
  /** An older backend name for the same event. */
  alternate?: string;
  /** Category reference_name for GET /events/list/{reference_name}/. */
  category: string;
  /** True once checked against the live API (scripts/check-event-map.mjs). */
  confirmed: boolean;
  prize?: number;
  prizeCash?: number;
  fee?: number;
  feeNote?: string;
  submissionDeadline?: string;
};

export const EVENT_MAP = MAP.events as Record<string, LiveEvent>;

/** The live identity for a design event name, or null when it is not confirmed yet. */
export function liveEvent(designName: string): LiveEvent | null {
  const e = EVENT_MAP[designName];
  return e?.confirmed ? e : null;
}

/** lowercased live name → page href, for linking API data (schedule) back to event pages. */
export function hrefByLiveName(): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [name, e] of Object.entries(EVENT_MAP)) {
    out[e.live.toLowerCase()] = `/events/${e.card}/`;
    out[name.toLowerCase()] = `/events/${e.card}/`;
  }
  return out;
}

const rupees = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 0 });

/** Published brochure details, available even when a registration route is pending. */
export function eventDetails(name: string): { prize?: string; fee?: string; submissionDeadline?: string } {
  const event = EVENT_MAP[name];
  if (!event) return {};
  const cash = event.prizeCash ? ` · ${rupees.format(event.prizeCash)} cash + goodies` : ' in goodies';
  return {
    prize: event.prize ? `Prize pool ${rupees.format(event.prize)}${cash}` : undefined,
    fee: event.feeNote || (event.fee ? `${rupees.format(event.fee)} per team` : undefined),
    submissionDeadline: event.submissionDeadline ? `Submission deadline ${event.submissionDeadline}` : undefined,
  };
}
