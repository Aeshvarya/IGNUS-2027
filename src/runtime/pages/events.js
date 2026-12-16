import { avatarSrc } from '../avatar-art.js';
import { mountRegistrationControl, registrationCatalog } from './registration.js';

/**
 * Events page: opens the pop-up for a line-up card (its events, venue, date and registration),
 * and keeps the bottom dock in step with the section on screen. Card data comes from the JSON
 * block the page renders ([data-ev-data]). A link to /events/#<card-id> opens that card's pop-up.
 */
export function mountEventBoard() {
  const pop = document.querySelector('[data-ev-pop]');
  const dataEl = document.querySelector('[data-ev-data]');
  const cleanups = [];
  const on = (el, ev, fn, opts) => { el.addEventListener(ev, fn, opts); cleanups.push(() => el.removeEventListener(ev, fn, opts)); };
  let registrationCleanups = [];
  const clearRegistrationControls = () => { registrationCleanups.forEach((fn) => fn()); registrationCleanups = []; };

  /* ---------- pop-up ---------- */
  let data = {};
  try { data = JSON.parse(dataEl?.textContent || '{}'); } catch { data = {}; }
  const $ = (s) => pop?.querySelector(s);
  let opener = null;

  const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };

  function open(id, from) {
    const d = data[id];
    if (!pop || !d) return;
    clearRegistrationControls();
    opener = from || null;
    pop.style.setProperty('--c', d.color);
    const img = $('[data-ev-pop-img]');
    img.src = avatarSrc(d.avatar);
    $('[data-ev-pop-section]').textContent = d.section;
    const alias = $('[data-ev-pop-alias]');
    alias.textContent = d.alias;
    alias.hidden = !d.alias;
    $('[data-ev-pop-title]').textContent = d.name;
    $('[data-ev-pop-blurb]').textContent = d.blurb;

    const list = $('[data-ev-pop-list]');
    const loadCategory = registrationCatalog();
    list.replaceChildren(...d.events.map((ev) => {
      const li = el('li');
      li.append(el('b', null, ev.name));
      if (ev.flagship) li.append(el('span', 'ev-pop-flag', 'Flagship'));
      if (ev.teamSize) li.append(el('span', 'ev-pop-team', ev.teamSize));
      if (ev.prize) li.append(el('p', 'registration-help', ev.prize));
      if (ev.fee) li.append(el('p', 'registration-help', ev.fee));
      if (ev.submissionDeadline) li.append(el('p', 'registration-help', ev.submissionDeadline));
      if (!d.walkIn && !d.tentative && !d.registrationPending) {
        const controls = el('div', 'event-registration');
        registrationCleanups.push(mountRegistrationControl(controls, ev.name, ev.live, loadCategory));
        li.append(controls);
      }
      return li;
    }));
    list.hidden = d.events.length === 0;

    $('[data-ev-pop-venue]').textContent = d.venue;
    $('[data-ev-pop-date]').textContent = d.date;

    const cta = $('[data-ev-pop-cta]');
    cta.replaceChildren();
    if (d.tentative) cta.append(el('p', 'ev-pop-walkin', 'Workshop fees are separate from passes. Registration will be announced.'));
    if (d.registrationPending) cta.append(el('p', 'ev-pop-walkin', 'The delegate registration link will be announced separately.'));
    if (d.walkIn) cta.append(el('p', 'ev-pop-walkin', 'Entry details and timings will be announced.'));
    const more = el('a', 'btn btn-ghost', 'Full details');
    more.href = `/events/${id}/`;
    cta.append(more);

    if (!pop.open) pop.showModal();
    pop.classList.remove('is-in');
    void pop.offsetWidth;
    pop.classList.add('is-in');
    pop.querySelector('.ev-pop-body')?.scrollTo(0, 0);
  }

  if (pop) {
    on(document, 'click', (e) => {
      const b = e.target instanceof Element ? e.target.closest('[data-ev-open]') : null;
      if (b) open(b.getAttribute('data-ev-open'), b);
    });
    on(pop, 'click', (e) => {
      // a click on the backdrop (outside the box) or on the close button closes it
      if (e.target === pop || (e.target instanceof Element && e.target.closest('[data-ev-pop-close]'))) pop.close();
    });
    on(pop, 'close', () => { opener?.focus({ preventScroll: true }); opener = null; });
    const fromHash = decodeURIComponent(location.hash.slice(1));
    if (data[fromHash]) open(fromHash, document.querySelector(`[data-ev-open="${CSS.escape(fromHash)}"]`));
  }

  /* ---------- dock: highlight the section on screen ---------- */
  const links = [...document.querySelectorAll('[data-ev-dock-link]')];
  const sections = [...document.querySelectorAll('[data-ev-section]')];
  let io = null;
  if (links.length && sections.length && 'IntersectionObserver' in window) {
    const mark = (id) => links.forEach((a) => a.toggleAttribute('aria-current', a.dataset.evDockLink === id));
    io = new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) mark(en.target.id);
    }, { rootMargin: '-45% 0px -50% 0px' });
    sections.forEach((s) => io.observe(s));
  }

  return () => { clearRegistrationControls(); cleanups.forEach((fn) => fn()); io?.disconnect(); if (pop?.open) pop.close(); };
}
