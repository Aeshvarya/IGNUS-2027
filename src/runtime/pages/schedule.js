import { request, WAKING_MESSAGE } from '../../lib/api/http';

const TZ = 'Asia/Kolkata';
const COLORS = ['var(--rani)', 'var(--saffron)', 'var(--acid)', 'var(--portal)', 'var(--jodhpur)'];

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const time = (iso) => new Date(iso).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: TZ });
const date = (iso) => new Date(iso).toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: TZ });
const dayNumber = (day) => Number(String(day).match(/\d+/)?.[0] ?? 999);
const colorFor = (type) => COLORS[[...String(type)].reduce((h, c) => h + c.charCodeAt(0), 0) % COLORS.length];

/** Events grouped by their "Day N" label, days in order, timed slots first, by start time. */
function group(events) {
  const days = new Map();
  for (const e of events) {
    const key = e.day || 'Day to be announced';
    if (!days.has(key)) days.set(key, []);
    days.get(key).push(e);
  }
  return [...days.entries()]
    .sort(([a], [b]) => dayNumber(a) - dayNumber(b))
    .map(([day, list]) => [day, list.sort((a, b) => (a.start_time ? Date.parse(a.start_time) : Infinity) - (b.start_time ? Date.parse(b.start_time) : Infinity) || a.id - b.id)]);
}

/** "Solo", "Team of 4", "Team of 2–5", or just "Team event" while the backend has no sizes (it sends 0). */
function teamLabel(e) {
  if (!e.team_event) return 'Solo';
  const min = Number(e.min_team_size) || 0, max = Number(e.max_team_size) || 0;
  if (!min || !max) return 'Team event';
  return min === max ? `Team of ${min}` : `Team of ${min}–${max}`;
}

function slot(e, links) {
  const li = el('li', 'slot');
  li.style.setProperty('--cat', colorFor(e.event_type));
  if (e.start_time) li.dataset.start = e.start_time;
  if (e.end_time) li.dataset.end = e.end_time;

  const when = el('span', 'slot-time');
  if (e.start_time) {
    const t = el('time', null, time(e.start_time));
    t.dateTime = e.start_time;
    when.append(t);
    if (e.end_time) when.append(el('small', null, `to ${time(e.end_time)}`));
  } else {
    when.append(el('small', null, 'Time to be announced'));
  }

  const body = el('div', 'slot-body');
  const h = el('h3', null, e.name);
  h.append(el('span', 'now-tag', 'Live'));
  const href = links[e.name.toLowerCase()];
  if (href) { const a = el('a'); a.href = href; a.append(h); body.append(a); } else body.append(h);
  body.append(el('p', null, [e.event_type, e.subtitle, teamLabel(e)].filter(Boolean).join(' · ')));

  li.append(when, el('span', 'slot-dot'), body);
  li.querySelector('.slot-dot').setAttribute('aria-hidden', 'true');
  return li;
}

/** Schedule: fetches the live schedule, builds accessible day tabs (arrow keys), opens on today during the fest and marks live slots. */
export function mountSchedule() {
  const root = document.querySelector('[data-schedule]');
  if (!root) return () => {};
  const state = root.querySelector('[data-sched-state]');
  const tabsEl = root.querySelector('[data-sched-tabs]');
  const panelsEl = root.querySelector('[data-sched-panels]');
  const links = JSON.parse(root.dataset.links || '{}');
  let tabs = [], panels = [], timer = 0, gone = false;

  function select(i, focus) {
    tabs.forEach((t, k) => { t.setAttribute('aria-selected', String(k === i)); t.tabIndex = k === i ? 0 : -1; });
    panels.forEach((p, k) => { p.hidden = k !== i; });
    if (focus) tabs[i].focus();
  }
  const onClick = (e) => { const i = tabs.indexOf(e.currentTarget); if (i >= 0) select(i, false); };
  const onKey = (e) => {
    const i = tabs.indexOf(e.currentTarget);
    if (e.key === 'ArrowRight') { e.preventDefault(); select((i + 1) % tabs.length, true); }
    if (e.key === 'ArrowLeft') { e.preventDefault(); select((i - 1 + tabs.length) % tabs.length, true); }
    if (e.key === 'Home') { e.preventDefault(); select(0, true); }
    if (e.key === 'End') { e.preventDefault(); select(tabs.length - 1, true); }
  };

  function markLive() {
    const now = Date.now();
    let today = -1;
    panels.forEach((p, k) => {
      p.querySelectorAll('.slot[data-start]').forEach((s) => {
        const a = Date.parse(s.dataset.start), b = s.dataset.end ? Date.parse(s.dataset.end) : a + 2 * 3600e3;
        s.classList.toggle('is-now', now >= a && now <= b);
        if (new Date(a).toDateString() === new Date(now).toDateString()) today = k;
      });
    });
    return today;
  }

  function showState(text, retry) {
    state.hidden = false;
    state.replaceChildren(text);
    if (retry) {
      const b = el('button', 'btn btn-ghost sched-retry', 'Try again');
      b.type = 'button';
      b.addEventListener('click', load);
      state.append(' ', b);
    }
  }

  function render(events) {
    const days = group(events);
    tabs = days.map(([day, list], i) => {
      const b = el('button', 'day-tab');
      b.type = 'button';
      b.id = `tab-${i}`;
      b.setAttribute('role', 'tab');
      b.setAttribute('aria-controls', `day-${i}`);
      const first = list.find((e) => e.start_time);
      b.append(el('b', null, day), el('small', null, first ? date(first.start_time) : 'Date soon'));
      b.addEventListener('click', onClick);
      b.addEventListener('keydown', onKey);
      return b;
    });
    panels = days.map(([day, list], i) => {
      const sec = el('section', 'panel-ink');
      sec.id = `day-${i}`;
      sec.setAttribute('role', 'tabpanel');
      sec.setAttribute('aria-labelledby', `tab-${i}`);
      sec.append(el('h2', 'sr-only', day));
      const ol = el('ol', 'timeline');
      ol.append(...list.map((e) => slot(e, links)));
      sec.append(ol);
      return sec;
    });
    tabsEl.replaceChildren(...tabs);
    panelsEl.replaceChildren(...panels);
    tabsEl.hidden = false;
    state.hidden = true;
    const today = markLive();
    select(today >= 0 ? today : 0, false);
    clearInterval(timer);
    timer = setInterval(markLive, 60000);
  }

  async function load() {
    root.setAttribute('aria-busy', 'true');
    showState('Loading the schedule…');
    const res = await request('/events/schedule/', { onSlow: () => { if (!gone) showState(WAKING_MESSAGE); } });
    if (gone) return;
    root.setAttribute('aria-busy', 'false');
    if (!res.ok) return showState(`Could not load the schedule. ${res.message}`, true);
    if (!Array.isArray(res.data) || res.data.length === 0) return showState('The schedule is not out yet. Check back soon.');
    render(res.data);
  }

  load();
  return () => {
    gone = true;
    clearInterval(timer);
    tabs.forEach((t) => { t.removeEventListener('click', onClick); t.removeEventListener('keydown', onKey); });
  };
}
