/**
 * Checks src/config/event-map.json against the live IGNUS API and reports what matches.
 *
 *   node scripts/check-event-map.mjs                       # default API base
 *   node scripts/check-event-map.mjs https://api.example   # another base
 *   node scripts/check-event-map.mjs [base] --write        # also save the confirmed matches
 *
 * An entry is confirmed when its exact live name or configured alternate appears in GET /events/list/
 * AND in its category's GET /events/list/{category}/. Case-only differences are reported, not fixed.
 */
import { readFileSync, writeFileSync } from 'node:fs';

const args = process.argv.slice(2);
const write = args.includes('--write');
const base = (args.find((a) => !a.startsWith('--')) || 'https://ignus27-euxr.onrender.com').replace(/\/$/, '');
const FILE = new URL('../src/config/event-map.json', import.meta.url);
const map = JSON.parse(readFileSync(FILE, 'utf8'));

async function get(path) {
  const res = await fetch(`${base}${path}`, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(90000) });
  if (!res.ok) throw new Error(`${res.status} on ${path}`);
  return res.json();
}

const all = await get('/events/list/');
const liveNames = new Set(all.map((e) => e.name));
const lower = new Map(all.map((e) => [e.name.toLowerCase(), e.name]));

const categories = {};
for (const ref of new Set(Object.values(map.events).map((e) => e.category))) {
  try { categories[ref] = new Set((await get(`/events/list/${encodeURIComponent(ref)}/`)).events.map((e) => e.name)); }
  catch (err) { categories[ref] = null; console.log(`category ${ref}: ${err.message}`); }
}

const rows = { ok: [], caseOnly: [], wrongCategory: [], missing: [] };
for (const [name, e] of Object.entries(map.events)) {
  const names = [e.live, e.alternate].filter(Boolean);
  const matches = names.filter((candidate) => liveNames.has(candidate));
  if (!matches.length) {
    const near = names.map((candidate) => lower.get(candidate.toLowerCase())).find(Boolean);
    (near ? rows.caseOnly : rows.missing).push(near ? `${name}: live name is "${near}"` : name);
    e.confirmed = false;
  } else if (!matches.some((candidate) => categories[e.category]?.has(candidate))) {
    rows.wrongCategory.push(`${name}: not in category "${e.category}"`);
    e.confirmed = false;
  } else {
    rows.ok.push(name);
    e.confirmed = true;
  }
}
const mapped = new Set(Object.values(map.events).flatMap((e) => [e.live, e.alternate].filter(Boolean)));
const unmapped = all.map((e) => e.name).filter((n) => !mapped.has(n));

console.log(`\nAPI ${base}: ${all.length} live events\n`);
console.log(`confirmed (${rows.ok.length}): ${rows.ok.join(', ') || '-'}`);
for (const [label, list] of [['name differs only in case', rows.caseOnly], ['wrong category', rows.wrongCategory], ['not on the API', rows.missing], ['live events with no design entry', unmapped]]) {
  if (list.length) console.log(`\n${label} (${list.length}):\n  ${list.join('\n  ')}`);
}
if (write) {
  writeFileSync(FILE, `${JSON.stringify(map, null, 2)}\n`);
  console.log('\nSaved src/config/event-map.json');
}
