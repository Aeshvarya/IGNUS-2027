import { AVATARS, AVATAR_KEYS, EVENT_CATEGORY_REFS, SITE } from '../../config/site';
import { state, setAvatar } from '../state.js';
import { mountAvatarArt } from '../avatar-art.js';
import {
  ApiError, hasBackend, loadUser, getProfile, getCategories, collectRegistered, getTeam, deregister,
  savedTeamId, forgetTeamId, errorMessage,
} from '../../lib/api';

/**
 * Player dashboard (/me): loads the player from the API, or sample data with ?demo,
 * then renders the character, the pass (3D, flips to its back) and the registered events by day.
 * Page data (pass details, day labels, the pool of events to recommend) comes from [data-me-data].
 *
 * Live data: user-details (name), user-profile-details (Ignus ID, college, amount_paid) and the
 * personalised category reads (is_registered). The API has no pass tier, lane, stay or QR yet, so
 * those show as placeholders; the sample QR is only ever drawn in demo mode.
 */
const DEMO_KEY = 'ignus27-demo-me';
const DEMO = {
  firstName: 'Manish', lastName: 'Kumar', igId: 'IG27-0427', college: 'IIT Jodhpur', avatar: 'artist',
  pass: { id: 'imperial-gold', code: 'IG27-IMP-GOLD-0427', paidOn: 'UPI, 12 Jan 2027' },
  events: [
    { id: 'graffiti-walls', name: 'Graffiti Walls', club: 'Fine Arts', day: 1, time: '11:00', venue: 'Old Mess wall', team: ['MK', 'RS', 'AV'], status: 'confirmed' },
    { id: 'digital-art', name: 'Digital Art', club: 'Fine Arts', day: 2, time: '14:00', venue: 'LHC 108', team: null, status: 'confirmed' },
    { id: 'photoshop-battle', name: 'Photoshop Battle', club: 'Fine Arts', day: 2, time: '17:30', venue: 'Computer Centre', team: null, status: 'confirmed' },
    { id: 'antarang', name: 'Antarang', club: 'Flagship', day: 3, time: '19:00', venue: 'Main stage', team: ['MK', 'PS', 'KJ', 'NA', 'DT', 'SR', 'VY', 'IB'], status: 'captain' },
    { id: 'short-film-making', name: 'Short Film Making', club: 'Digital Media', day: 4, time: '12:00', venue: 'Online submission', team: ['MK', 'AR', 'TS'], need: 1, status: 'waiting' },
  ],
};

const PENDING = 'Shown once confirmed';
const initials = (name) => (name || '?').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
const prettyRef = (ref) => ref.charAt(0).toUpperCase() + ref.slice(1).replace(/-/g, ' ');
const istTime = (iso) => {
  const d = iso ? new Date(iso) : null;
  return d && !Number.isNaN(+d) ? d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: SITE.timezone }) : 'TBA';
};

/** A registered event from the API, in the row shape the dashboard renders. */
async function toRow(e, igId) {
  const row = {
    id: e.name, apiName: e.name, name: e.name, club: e.category,
    day: Number((e.day || '').match(/\d+/)?.[0]) || 0, time: istTime(e.start_time), venue: 'Venue TBA',
    teamEvent: !!e.team_event, team: null, status: 'confirmed',
  };
  const teamId = e.team_event && igId ? savedTeamId(igId, e.name) : null;
  if (teamId) {
    try {
      const t = await getTeam(teamId);
      const people = [t.leader, ...t.members.filter((m) => m.id !== t.leader.id)];
      row.team = people.map((m) => initials(m.name));
      if (t.leader.id === igId) row.status = 'captain';
    } catch { /* no team details: still shown as a team event */ }
  }
  return row;
}

/** Everything /me shows for the signed-in player; null when signed out. */
async function loadLive() {
  if (!hasBackend) return null;
  const user = await loadUser({ force: true });
  if (!user) return null;
  let profile = null;
  if (user.profile_complete) {
    try { profile = await getProfile(); } catch (e) { if (!(e instanceof ApiError && e.status === 404)) throw e; }
  }
  const me = {
    live: true, firstName: user.first_name, lastName: user.last_name,
    igId: profile?.registration_code || '', college: profile?.college || '', avatar: null,
    needsProfile: !profile, paid: !!profile?.amount_paid, pass: null, events: [], failed: [],
  };
  if (profile) await loadEvents(me);
  return me;
}

async function loadEvents(me) {
  const { events, failed } = collectRegistered(await getCategories(EVENT_CATEGORY_REFS));
  me.events = await Promise.all(events.map((e) => toRow(e, me.igId)));
  me.failed = failed;
}

const isTeam = (e) => (e.teamEvent != null ? e.teamEvent : !!(e.team && e.team.length));
const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

/** Sample-only stand-in for a QR (not scannable): a seeded grid with the three finder squares. */
function sampleCode(text) {
  let s = [...text].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) || 1;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const N = 25, cells = [];
  const finder = (x, y) => [[0, 0], [N - 7, 0], [0, N - 7]].some(([fx, fy]) => x >= fx && x < fx + 7 && y >= fy && y < fy + 7);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (!finder(x, y) && rnd() > 0.52) cells.push(`M${x} ${y}h1v1h-1z`);
  const fp = ([fx, fy]) => `M${fx} ${fy}h7v7h-7zM${fx + 1} ${fy + 1}v5h5v-5zM${fx + 2} ${fy + 2}h3v3h-3z`;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${N} ${N}`);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', cells.join('') + [[0, 0], [N - 7, 0], [0, N - 7]].map(fp).join(''));
  p.setAttribute('fill-rule', 'evenodd');
  svg.append(p);
  return svg;
}

export function mountMe() {
  const root = document.querySelector('[data-me-root]');
  const dataEl = document.querySelector('[data-me-data]');
  if (!root || !dataEl) return () => {};
  let D;
  try { D = JSON.parse(dataEl.textContent || '{}'); } catch { return () => {}; }
  const $ = (s) => root.querySelector(s);
  const cleanups = [];
  const on = (n, ev, fn) => { n.addEventListener(ev, fn); cleanups.push(() => n.removeEventListener(ev, fn)); };
  const art = mountAvatarArt($('[data-art]'));
  const toastEl = document.querySelector('[data-me-toast]');
  let toastT = 0;
  const toast = (m) => { if (!toastEl) return; toastEl.textContent = m; toastEl.classList.add('on'); clearTimeout(toastT); toastT = setTimeout(() => toastEl.classList.remove('on'), 2200); };

  const demo = new URLSearchParams(location.search).has('demo');
  let me = null;
  let filter = 'all';
  let confirmId = null;
  let added = null;
  let alive = true;

  const saveDemo = () => { try { localStorage.setItem(DEMO_KEY, JSON.stringify(me)); } catch { /* storage off */ } };
  const loadDemo = () => { try { const s = JSON.parse(localStorage.getItem(DEMO_KEY) || 'null'); if (s && Array.isArray(s.events)) return s; } catch { /* storage off */ } return structuredClone(DEMO); };
  const cls = () => (AVATARS[state.avatar] ? state.avatar : AVATARS[me?.avatar] ? me.avatar : AVATAR_KEYS[0]);

  function showClass(animate) {
    const k = cls(), a = AVATARS[k];
    root.style.setProperty('--c', a.color);
    art.show(k, { animate });
    $('[data-me-cls]').textContent = a.name;
    $('[data-me-cls-line]').textContent = a.line;
    $('[data-me-recs-cls]').textContent = (/^[aeiou]/i.test(a.name) ? 'an ' : 'a ') + a.name;
    root.querySelectorAll('[data-me-class]').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.meClass === k)));
    renderRecs();
  }

  function renderLivePass() {
    const has = me.paid;
    $('[data-me-pass-wrap]').hidden = !has;
    $('[data-me-hint]').hidden = !has;
    $('[data-me-facts]').hidden = !has;
    $('[data-me-nopass]').hidden = has;
    if (!has) {
      const profile = me.needsProfile;
      $('[data-me-nopass-title]').textContent = profile ? 'Finish your profile' : 'No pass yet';
      $('[data-me-nopass-text]').textContent = profile
        ? 'Add your phone, college and state to get your Ignus ID. Then pick a pass.'
        : 'Your pass gets you through the gate and into the events. Pick one to finish setting up.';
      const link = $('[data-me-nopass-link]');
      link.textContent = profile ? 'Complete your profile' : 'Choose a pass';
      link.href = profile ? '/profile/' : '/passes/';
      return;
    }
    // paid: real facts (name, Ignus ID, paid); the rest is not in the API yet
    $('.me-front').dataset.lane = '';
    $('[data-mp-tier]').textContent = 'IGNUS ’27 pass';
    $('[data-mp-lane]').textContent = 'Lane TBA';
    $('[data-mp-name]').textContent = `${me.firstName} ${me.lastName}`;
    $('[data-mp-code]').textContent = me.igId;
    $('[data-mp-note]').textContent = 'Gate lane and entry times are shared before the fest.';
    const qr = $('[data-mp-qr]');
    qr.classList.add('is-pending');
    qr.replaceChildren('Entry QR appears here closer to the fest');
    const facts = [['Payment', 'Paid'], ['Pass tier', PENDING], ['Amount and date', PENDING], ['Entry lane', PENDING], ['Stay', PENDING]];
    $('[data-me-facts]').replaceChildren(...facts.map(([t, d]) => {
      const w = el('div');
      w.append(el('dt', null, t), el('dd', d === PENDING ? 'is-pending' : null, d));
      return w;
    }));
  }

  function renderPass() {
    if (me.live) { renderLivePass(); return; }
    const p = me.pass && D.passes[me.pass.id];
    $('[data-me-pass-wrap]').hidden = !p;
    $('[data-me-hint]').hidden = !p;
    $('[data-me-facts]').hidden = !p;
    $('[data-me-nopass]').hidden = !!p;
    if (!p) return;
    $('.me-front').dataset.lane = p.lane;
    $('[data-mp-tier]').textContent = p.name;
    $('[data-mp-lane]').textContent = `${p.lane === 'silver' ? 'Silver' : 'Gold'} Lane`;
    $('[data-mp-name]').textContent = `${me.firstName} ${me.lastName}`;
    $('[data-mp-code]').textContent = me.pass.code;
    const lastDay = p.tier === 'pronite';
    $('[data-mp-note]').textContent = `${p.lane === 'silver' ? 'Silver' : 'Gold'} Lane entry, ${lastDay ? 'last day only' : 'all four days'}. Scan once per day at the main gate.`;
    const qr = $('[data-mp-qr]');
    if (me.pass.qr && /^(https:|data:image\/)/.test(me.pass.qr)) { const img = el('img'); img.src = me.pass.qr; img.alt = 'Entry QR code'; qr.replaceChildren(img); }
    else { qr.replaceChildren(sampleCode(me.pass.code)); if (demo) qr.append(el('small', null, 'Sample QR')); }
    const stay = p.perks.find((x) => /accommodation/i.test(x));
    const facts = [
      ['Amount paid', `${p.price} + GST${me.pass.paidOn ? ` · ${me.pass.paidOn}` : ''}`],
      ['Entry', `${p.lane === 'silver' ? 'Silver' : 'Gold'} Lane, ${lastDay ? D.days[4] : D.festDates}`],
      ['Stay', stay ? 'Accommodation included · room at check-in' : 'No accommodation with this pass'],
      ['Events', p.perks[p.perks.length - 1]],
    ];
    $('[data-me-facts]').replaceChildren(...facts.map(([t, d]) => { const w = el('div'); w.append(el('dt', null, t), el('dd', null, d)); return w; }));
  }

  function renderLog() {
    const evs = me.events;
    const days = new Set(evs.map((e) => e.day).filter(Boolean)).size;
    const teams = evs.filter(isTeam).length;
    const failed = me.failed || [];
    $('[data-me-failed]').hidden = !failed.length;
    $('[data-me-failed-text]').textContent = failed.length ? `Could not load ${failed.map(prettyRef).join(', ')}, so some registrations may be missing.` : '';
    $('[data-me-sum]').textContent = evs.length
      ? `${evs.length} event${evs.length === 1 ? '' : 's'}${days ? ` across ${days} day${days === 1 ? '' : 's'}` : ''} · ${teams} with a team`
      : me.needsProfile ? 'Finish your profile to register for events.'
      : failed.length ? 'Your events could not all be loaded.'
      : 'No events yet. Pick a few below or browse the Events page.';
    $('[data-me-count]').textContent = `${evs.length} registered`;
    $('[data-me-lvl]').textContent = `Level ${String(Math.max(1, Math.ceil(evs.length / 2) + 1)).padStart(2, '0')}`;
    const list = evs.filter((e) => filter === 'all' || (filter === 'team' ? isTeam(e) : !isTeam(e)));
    const box = $('[data-me-days]');
    if (!list.length) { box.replaceChildren(el('p', 'me-empty', evs.length ? `No ${filter} events.` : 'Your quest log is empty.')); return; }
    const byDay = new Map();
    list.slice().sort((a, b) => a.day - b.day || a.time.localeCompare(b.time)).forEach((e) => { if (!byDay.has(e.day)) byDay.set(e.day, []); byDay.get(e.day).push(e); });
    box.replaceChildren(...[...byDay].map(([d, items]) => {
      const wrap = el('div', 'me-day');
      wrap.append(el('h3', null, D.days[d] || (d ? `Day ${d}` : 'Date to be announced')), ...items.map(row));
      return wrap;
    }));
  }

  function row(e) {
    const a = el('article', `me-ev${added === e.id ? ' is-new' : ''}`);
    const t = el('time', null, e.time);
    t.append(el('small', null, e.time === 'TBA' ? 'Time' : /online/i.test(e.venue) ? 'Deadline' : 'Reporting'));
    const mid = el('div');
    mid.append(el('span', 'me-tag', e.club), el('h4', null, e.name));
    const meta = el('p', 'me-meta');
    meta.append(el('span', null, e.venue), el('span', null, isTeam(e) ? 'Team event' : 'Solo'));
    mid.append(meta);
    if (e.team && e.team.length) {
      const tm = el('div', 'me-team');
      e.team.slice(0, 5).forEach((i) => tm.append(el('i', null, i)));
      const more = e.team.length > 5 ? `+${e.team.length - 5} · ` : '';
      tm.append(el('span', null, `${more}Team of ${e.team.length + (e.need || 0)}`));
      mid.append(tm);
    }
    const side = el('div', 'me-side');
    const chip = e.status === 'captain' ? el('span', 'me-chip cap', 'Team captain')
      : e.status === 'waiting' ? el('span', 'me-chip wait', `Waiting for ${e.need || 1} teammate${(e.need || 1) === 1 ? '' : 's'}`)
      : el('span', 'me-chip ok', 'Confirmed');
    const acts = el('div', 'me-acts');
    const rule = el('a', null, 'Rulebook'); rule.href = '/events/#rulebook';
    const drop = el('button', confirmId === e.id ? 'sure' : '', confirmId === e.id ? 'Confirm withdraw' : 'Withdraw');
    drop.type = 'button'; drop.dataset.meDrop = e.id;
    acts.append(rule, drop);
    side.append(chip, acts);
    a.append(t, mid, side);
    return a;
  }

  function renderRecs() {
    if (!me) return;
    const k = cls();
    const have = new Set(me.events.map((e) => e.id));
    const picks = D.pool.filter((p) => p.avatar === k && !have.has(p.id)).slice(0, 3);
    $('[data-me-recs]').replaceChildren(...picks.map((p) => {
      const c = el('article', 'me-rec');
      c.style.setProperty('--k', D.colors[p.avatar]);
      c.append(el('span', 'me-tag', p.club), el('h3', null, p.name), el('p', null, p.blurb));
      if (p.walkIn) c.append(el('span', 'me-rec-walk', 'No registration · just turn up'));
      else if (demo) { const b = el('button', 'btn btn-primary', 'Register'); b.type = 'button'; b.dataset.meAdd = p.id; c.append(b); }
      else if (p.register) { const l = el('a', 'btn btn-primary', 'Register'); l.href = p.register; c.append(l); }
      else { const s = el('span', 'btn btn-primary', 'Opens soon'); s.setAttribute('aria-disabled', 'true'); c.append(s); }
      return c;
    }));
  }

  function renderAll(animate) {
    $('[data-me-name]').textContent = `${me.firstName} ${me.lastName}`;
    $('[data-me-welcome]').textContent = demo ? 'Demo mode · sample data' : `Welcome back, ${me.firstName}`;
    $('[data-me-id]').textContent = me.igId || '—';
    $('[data-me-college]').textContent = me.college || '—';
    $('[data-me-demo]').hidden = !demo;
    showClass(animate);
    renderPass();
    renderLog();
  }

  on(root, 'click', async (ev) => {
    const t = ev.target instanceof Element ? ev.target : null;
    if (!t || !me) return;
    const c = t.closest('[data-me-class]');
    if (c) { setAvatar(c.dataset.meClass); showClass(true); return; }
    const f = t.closest('[data-me-filter]');
    if (f) { filter = f.dataset.meFilter; root.querySelectorAll('[data-me-filter]').forEach((b) => b.setAttribute('aria-pressed', String(b === f))); renderLog(); return; }
    if (t.closest('[data-me-pass]')) {
      const p = t.closest('[data-me-pass]'); const flip = !p.classList.contains('flip');
      p.classList.toggle('flip', flip); p.style.transform = ''; p.setAttribute('aria-pressed', String(flip)); return;
    }
    const add = t.closest('[data-me-add]');
    if (add && demo) {
      const p = D.pool.find((x) => x.id === add.dataset.meAdd); if (!p) return;
      me.events.push({ id: p.id, name: p.name, club: p.club, day: 2, time: '15:00', venue: 'TBA', team: null, status: 'confirmed' });
      added = p.id; confirmId = null; saveDemo(); renderLog(); renderRecs(); toast(`${p.name} added`); return;
    }
    const drop = t.closest('[data-me-drop]');
    if (drop) {
      const id = drop.dataset.meDrop;
      const e = me.events.find((x) => x.id === id);
      if (confirmId !== id) {
        confirmId = id; added = null; renderLog();
        if (e?.status === 'captain') toast('You are the captain: withdrawing can remove your whole team.');
        return;
      }
      if (!demo) {
        drop.disabled = true;
        try {
          await deregister(e.apiName);
          forgetTeamId(me.igId, e.apiName);
        } catch (err) { drop.disabled = false; toast(errorMessage(err, 'withdraw')); return; }
      }
      me.events = me.events.filter((x) => x.id !== id);
      confirmId = null; if (demo) saveDemo(); renderLog(); renderRecs(); toast(`Withdrew from ${e ? e.name : 'event'}`);
      if (!demo) refreshEvents(); // read back what the server now has
      return;
    }
    if (t.closest('[data-me-retry]')) { refreshEvents(); return;
    }
    if (t.closest('[data-me-reset]')) { me = structuredClone(DEMO); setAvatar(DEMO.avatar); added = confirmId = null; saveDemo(); renderAll(true); toast('Demo reset'); }
  });

  // gentle tilt on the pass for mouse users
  const passBtn = $('[data-me-pass]');
  if (passBtn && matchMedia('(hover: hover)').matches && !state.reduceMotion) {
    on(passBtn, 'pointermove', (e) => { if (passBtn.classList.contains('flip')) return; const r = passBtn.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5; passBtn.style.transform = `rotateY(${x * 16}deg) rotateX(${-y * 12}deg)`; });
    on(passBtn, 'pointerleave', () => { if (!passBtn.classList.contains('flip')) passBtn.style.transform = ''; });
  }

  async function refreshEvents() {
    if (!me?.live || me.needsProfile) return;
    const btn = $('[data-me-retry]');
    btn.disabled = true;
    try { await loadEvents(me); } catch (err) { toast(errorMessage(err, 'load')); }
    btn.disabled = false;
    if (alive) { renderLog(); renderRecs(); }
  }

  async function start() {
    const loading = $('[data-me-loading]');
    loading.hidden = false;
    loading.textContent = 'Loading your save…';
    try {
      me = demo ? loadDemo() : await loadLive();
    } catch (err) {
      if (!alive) return;
      loading.textContent = errorMessage(err, 'load');
      const b = el('button', null, 'Try again');
      b.type = 'button';
      b.addEventListener('click', start, { once: true });
      loading.append(b);
      return;
    }
    if (!alive) return;
    loading.hidden = true;
    if (!me) { $('[data-me-out]').hidden = false; return; }
    if (me.avatar && AVATARS[me.avatar] && !state.avatar) setAvatar(me.avatar);
    $('[data-me-dash]').hidden = false;
    renderAll(true);
  }
  start();

  return () => { alive = false; clearTimeout(toastT); art.destroy(); cleanups.forEach((fn) => fn()); };
}
