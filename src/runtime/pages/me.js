import { AVATARS, AVATAR_KEYS, SITE } from '../../config/site.js';
import { state, setAvatar } from '../state.js';
import { mountAvatarArt } from '../avatar-art.js';
import { navigate } from 'astro:transitions/client';
import { mountOpenCheckouts } from './open-checkouts.js';
import { respondToTeamInvitation } from '../../lib/api/commerce';
import { getMe, deregister, logout } from '../../lib/api/accounts.js';

/**
 * Player dashboard (/me): loads the player from GET /api/accounts/me/ (adapted by fromApi), or sample data with ?demo,
 * then renders the character, the pass (3D, flips to the QR) and the registered events by day.
 * Page data (pass details, day labels, the pool of events to recommend) comes from [data-me-data].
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

const slug = (s) => s.toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const initials = (name) => name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0].toUpperCase()).join('') || '?';
const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: SITE.timezone }) : 'TBA');

/**
 * Maps the backend dashboard (MeResponse in lib/api/accounts.ts) onto the shape this page renders.
 * The pass is matched to src/content/passes.json by name; an unknown pass falls back to what the API says.
 * Events keep the backend name in apiName, which is what withdrawing needs.
 */
function fromApi(r, D) {
  const byName = Object.entries(D.passes).find(([, p]) => r.pass && p.name.toLowerCase() === r.pass.name.toLowerCase());
  return {
    firstName: r.user.first_name, lastName: r.user.last_name,
    igId: r.profile?.registration_code || '—', college: r.profile?.college || '',
    profileComplete: r.user.profile_complete,
    invitations: r.team_invitations || [],
    pass: r.pass && {
      id: byName ? byName[0] : null, code: r.profile?.registration_code || '', qr: r.pass.qr_url, paid: r.pass.paid, accommodation: r.pass.accommodation,
      fallback: { name: r.pass.name, price: null, lane: r.pass.is_gold ? 'gold' : 'silver', tier: '', perks: r.pass.accommodation ? ['Accommodation included'] : [] },
    },
    events: r.events.map((e) => {
      const t = e.team;
      const people = t ? [t.leader, ...t.members] : [];
      const need = t ? Math.max(0, t.min_team_size - people.length) : 0;
      return {
        id: slug(e.name), apiName: e.name, name: e.name, club: e.event_type || 'Event',
        day: Number(e.day) || 1, time: clock(e.start_time), venue: '',
        team: t ? people.map((p) => initials(p.name)) : null, teamId: t?.id, need,
        status: t && t.is_leader ? 'captain' : need > 0 ? 'waiting' : 'confirmed',
      };
    }),
  };
}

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

  function renderPass() {
    // An unpaid pass is not an entry pass yet: show the "no pass" panel with a payment note.
    const p = me.pass && me.pass.paid !== false ? D.passes[me.pass.id] || me.pass.fallback : null;
    $('[data-me-pass-wrap]').hidden = !p;
    $('[data-me-hint]').hidden = !p;
    $('[data-me-facts]').hidden = !p;
    const none = $('[data-me-nopass]');
    none.hidden = !!p;
    if (!p) {
      if (me.pass && me.pass.paid === false) {
        none.querySelector('b').textContent = 'Payment pending';
        none.querySelector('p').textContent = 'Your pass is reserved. Finish the payment to get your entry QR.';
        none.querySelector('a').textContent = 'Go to passes';
      }
      return;
    }
    $('.me-front').dataset.lane = p.lane;
    $('[data-mp-tier]').textContent = p.name;
    $('[data-mp-lane]').textContent = `${p.lane === 'silver' ? 'Silver' : 'Gold'} Lane`;
    $('[data-mp-name]').textContent = `${me.firstName} ${me.lastName}`;
    $('[data-mp-code]').textContent = me.pass.code;
    const lastDay = p.tier === 'pronite';
    $('[data-mp-note]').textContent = `${p.lane === 'silver' ? 'Silver' : 'Gold'} Lane entry, ${lastDay ? 'last day only' : 'the full fest'}. Scan once per day at the main gate.`;
    const qr = $('[data-mp-qr]');
    if (demo) {
      qr.replaceChildren(sampleCode(me.pass.code), el('small', null, 'Sample QR'));
    } else if (me.pass.qr?.startsWith('data:image/png;base64,')) {
      const img = el('img');
      img.src = me.pass.qr;
      img.alt = 'Entry QR code';
      qr.replaceChildren(img);
    } else {
      qr.replaceChildren(el('small', 'mp-qr-unavailable', 'QR unavailable. Show your IGNUS ID to gate staff.'));
    }
    const stay = me.pass.accommodation ?? (p.tier === 'imperial');
    const stayDetails = stay
      ? (p.tier === 'imperial' ? 'Accommodation and meals included' : 'Accommodation included')
      : 'No accommodation with this pass';
    const facts = [
      ['Amount paid', p.price ? `${p.price} + GST${me.pass.paidOn ? ` · ${me.pass.paidOn}` : ''}` : 'Paid'],
      ['Entry', `${p.lane === 'silver' ? 'Silver' : 'Gold'} Lane, ${lastDay ? D.days[D.finalDay] : D.festDates}`],
      ['Stay', stayDetails],
      ['Events', p.perks[p.perks.length - 1] || 'See the pass details'],
    ];
    $('[data-me-facts]').replaceChildren(...facts.map(([t, d]) => { const w = el('div'); w.append(el('dt', null, t), el('dd', null, d)); return w; }));
  }

  function renderLog() {
    const evs = me.events;
    const days = new Set(evs.map((e) => e.day)).size;
    const teams = evs.filter((e) => e.team && e.team.length).length;
    $('[data-me-sum]').textContent = evs.length ? `${evs.length} event${evs.length === 1 ? '' : 's'} across ${days} day${days === 1 ? '' : 's'} · ${teams} with a team` : 'No events yet. Pick a few below or browse the Events page.';
    $('[data-me-count]').textContent = `${evs.length} registered`;
    $('[data-me-lvl]').textContent = `Level ${String(Math.max(1, Math.ceil(evs.length / 2) + 1)).padStart(2, '0')}`;
    const list = evs.filter((e) => filter === 'all' || (filter === 'team' ? e.team && e.team.length : !(e.team && e.team.length)));
    const box = $('[data-me-days]');
    if (!list.length) { box.replaceChildren(el('p', 'me-empty', evs.length ? `No ${filter} events.` : 'Your quest log is empty.')); return; }
    const byDay = new Map();
    list.slice().sort((a, b) => a.day - b.day || a.time.localeCompare(b.time)).forEach((e) => { if (!byDay.has(e.day)) byDay.set(e.day, []); byDay.get(e.day).push(e); });
    box.replaceChildren(...[...byDay].map(([d, items]) => {
      const wrap = el('div', 'me-day');
      wrap.append(el('h3', null, D.days[d] || `Day ${d}`), ...items.map(row));
      return wrap;
    }));
  }

  function row(e) {
    const a = el('article', `me-ev${added === e.id ? ' is-new' : ''}`);
    const t = el('time', null, e.time);
    t.append(el('small', null, /online/i.test(e.venue) ? 'Deadline' : 'Reporting'));
    const mid = el('div');
    mid.append(el('span', 'me-tag', e.club), el('h4', null, e.name));
    const meta = el('p', 'me-meta');
    if (e.venue) meta.append(el('span', null, e.venue));
    meta.append(el('span', null, e.team && e.team.length ? 'Team event' : 'Solo'));
    mid.append(meta);
    if (e.team && e.team.length) {
      const tm = el('div', 'me-team');
      e.team.slice(0, 5).forEach((i) => tm.append(el('i', null, i)));
      const more = e.team.length > 5 ? `+${e.team.length - 5} · ` : '';
      tm.append(el('span', null, `${more}Team of ${e.team.length + (e.need || 0)}`));
      if (e.teamId) tm.append(el('span', null, `Team ID ${e.teamId}`));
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

  function renderInvitations() {
    const invitations = me.invitations || [];
    $('[data-me-invitations]').hidden = invitations.length === 0;
    $('[data-me-invitation-list]').replaceChildren(...invitations.map((invitation) => {
      const row = el('li', 'panel-ink');
      const expires = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeZone: SITE.timezone })
        .format(new Date(invitation.expires_at));
      row.append(el('strong', null, invitation.event), el('p', null, `Led by ${invitation.leader_name} · Expires ${expires}`));
      const buttons = el('div', 'me-invitation-actions');
      for (const [label, accept] of [['Accept', true], ['Decline', false]]) {
        const button = el('button', accept ? 'btn btn-primary' : 'btn btn-ghost', label);
        button.type = 'button';
        button.dataset.meInvitation = invitation.id;
        button.dataset.accept = String(accept);
        buttons.append(button);
      }
      row.append(buttons);
      return row;
    }));
  }

  function renderAll(animate) {
    $('[data-me-name]').textContent = `${me.firstName} ${me.lastName}`;
    $('[data-me-welcome]').textContent = demo ? 'Registration complete · Profile created' : `Welcome back, ${me.firstName}`;
    $('[data-me-id]').textContent = me.igId;
    $('[data-me-college]').textContent = me.college || '—';
    $('[data-me-demo]').hidden = !demo;
    showClass(animate);
    renderPass();
    renderInvitations();
    renderLog();
  }

  on(root, 'click', async (ev) => {
    const t = ev.target instanceof Element ? ev.target : null;
    if (!t || !me) return;
    const invitationButton = t.closest('[data-me-invitation]');
    if (invitationButton) {
      const { meInvitation: id, accept } = invitationButton.dataset;
      const buttons = invitationButton.parentElement.querySelectorAll('button');
      buttons.forEach((button) => { button.disabled = true; });
      const result = await respondToTeamInvitation(id, accept === 'true');
      if (!alive) return;
      if (!result.ok) {
        toast(result.status === 404 ? 'This invitation is no longer available.' : result.message);
        buttons.forEach((button) => { button.disabled = false; });
        return;
      }
      me.invitations = me.invitations.filter((invitation) => invitation.id !== id);
      renderInvitations();
      toast(accept === 'true' ? 'You joined the team.' : 'Invitation declined.');
      if (accept === 'true') {
        const refreshed = await getMe();
        if (alive && refreshed.ok) {
          me.events = fromApi(refreshed.data, D).events;
          renderLog();
          renderRecs();
        }
      }
      return;
    }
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
      if (confirmId !== id) { confirmId = id; added = null; renderLog(); return; }
      const e = me.events.find((x) => x.id === id);
      if (!demo) { const r = await deregister(e ? e.apiName : id); if (!r.ok) { toast(r.message); return; } }
      me.events = me.events.filter((x) => x.id !== id);
      confirmId = null; if (demo) saveDemo(); renderLog(); renderRecs(); toast(`Withdrew from ${e ? e.name : 'event'}`);
      return;
    }
    if (t.closest('[data-me-logout]')) {
      if (!demo) await logout();
      navigate('/login/');
      return;
    }
    if (t.closest('[data-me-reset]')) { me = structuredClone(DEMO); setAvatar(DEMO.avatar); added = confirmId = null; saveDemo(); renderAll(true); toast('Demo reset'); }
  });

  // gentle tilt on the pass for mouse users
  const passBtn = $('[data-me-pass]');
  if (passBtn && matchMedia('(hover: hover)').matches && !state.reduceMotion) {
    on(passBtn, 'pointermove', (e) => { if (passBtn.classList.contains('flip')) return; const r = passBtn.getBoundingClientRect(); const x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5; passBtn.style.transform = `rotateY(${x * 16}deg) rotateX(${-y * 12}deg)`; });
    on(passBtn, 'pointerleave', () => { if (!passBtn.classList.contains('flip')) passBtn.style.transform = ''; });
  }

  (async () => {
    if (demo) me = loadDemo();
    else {
      const r = await getMe(() => { $('[data-me-loading]').textContent = 'Waking up the IGNUS servers…'; });
      me = r.ok ? fromApi(r.data, D) : null;
      if (!r.ok && r.status !== 401) $('[data-me-out] .page-lede').textContent = r.message;
    }
    if (!alive) return;
    $('[data-me-loading]').hidden = true;
    if (!me) { $('[data-me-out]').hidden = false; return; }
    if (!demo && !me.profileComplete) { navigate('/profile/'); return; }
    if (me.avatar && AVATARS[me.avatar] && !state.avatar) setAvatar(me.avatar);
    $('[data-me-dash]').hidden = false;
    renderAll(true);
    if (!demo) cleanups.push(mountOpenCheckouts($('#open-checkouts')));
  })();

  return () => { alive = false; clearTimeout(toastT); art.destroy(); cleanups.forEach((fn) => fn()); };
}
