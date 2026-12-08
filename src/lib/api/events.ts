import { request } from './client';
import type { ApiEvent, Category, Team } from './types';

/**
 * Event endpoints used by accounts and /me. Registration, teams and checkout (Aarav) live alongside.
 * Only a category read with a session fills is_registered; the public list never does.
 */

export const getCategory = (referenceName: string) =>
  request<Category>(`events/list/${encodeURIComponent(referenceName)}/`);

/** 204. Use the live event name exactly as the API returned it. A leader withdrawing can remove the team. */
export const deregister = (eventName: string) =>
  request<null>('events/deregister/', { method: 'POST', body: { event_name: eventName } });

/** Leader or member only. */
export const getTeam = (teamId: string) =>
  request<Team>('events/team-details/', { query: { team_id: teamId } });

export type CategoryResult =
  | { ref: string; ok: true; category: Category }
  | { ref: string; ok: false; error: unknown };

/** Reads several categories in parallel; one failure does not hide the others. */
export async function getCategories(refs: readonly string[]): Promise<CategoryResult[]> {
  const settled = await Promise.allSettled(refs.map((r) => getCategory(r)));
  return settled.map((s, i) => (s.status === 'fulfilled'
    ? { ref: refs[i], ok: true as const, category: s.value }
    : { ref: refs[i], ok: false as const, error: s.reason }));
}

export type RegisteredEvent = ApiEvent & { category: string; categoryRef: string };

/** The participant's registrations from personalised category reads, plus which categories failed. */
export function collectRegistered(results: CategoryResult[]): { events: RegisteredEvent[]; failed: string[] } {
  const events: RegisteredEvent[] = [];
  const failed: string[] = [];
  for (const r of results) {
    if (!r.ok) { failed.push(r.ref); continue; }
    for (const e of r.category.events) {
      if (e.is_registered) events.push({ ...e, category: r.category.name, categoryRef: r.category.reference_name });
    }
  }
  return { events, failed };
}

/* ---- Team IDs: the API has no "my teams" endpoint, so the ID returned at registration is kept per user. */
const TEAM_KEY = 'ignus27-teams';

/** { [ignusId]: { [eventName]: teamId } } in localStorage. Written by the registration flow. */
function readTeams(): Record<string, Record<string, string>> {
  try { return JSON.parse(localStorage.getItem(TEAM_KEY) || '{}') || {}; } catch { return {}; }
}
export function savedTeamId(ignusId: string, eventName: string): string | null {
  return readTeams()[ignusId]?.[eventName] ?? null;
}
export function saveTeamId(ignusId: string, eventName: string, teamId: string): void {
  const all = readTeams();
  all[ignusId] = { ...all[ignusId], [eventName]: teamId };
  try { localStorage.setItem(TEAM_KEY, JSON.stringify(all)); } catch { /* storage off */ }
}
export function forgetTeamId(ignusId: string, eventName: string): void {
  const all = readTeams();
  if (!all[ignusId]) return;
  delete all[ignusId][eventName];
  try { localStorage.setItem(TEAM_KEY, JSON.stringify(all)); } catch { /* storage off */ }
}
