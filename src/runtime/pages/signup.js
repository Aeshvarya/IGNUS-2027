import { mountAuth } from './auth.js';
import { state, setAvatar } from '../state.js';
import { AVATARS } from '../../config/site';

/**
 * Sign-up page: the shared auth form, plus the character-creation extras.
 * - Class picker: the same avatar the home page sets (saved locally, recolours the site), not sent to the backend.
 * - Player pass: name, initials and class update as you type; the XP bar fills with the form.
 * - Shield meter: a rough password-strength hint.
 */
export function mountSignup() {
  const unmountAuth = mountAuth();
  const pass = document.querySelector('[data-ppass]');
  const form = document.querySelector('[data-auth-form="signup"]');
  if (!pass || !form) return unmountAuth;
  const $ = (s) => pass.querySelector(s);
  const cleanups = [];
  const on = (el, ev, fn) => { el.addEventListener(ev, fn); cleanups.push(() => el.removeEventListener(ev, fn)); };

  const showClass = (key) => {
    const a = AVATARS[key];
    if (!a) return;
    pass.style.setProperty('--cls', a.color);
    $('[data-pp-class]').textContent = a.name;
    $('[data-pp-line]').textContent = a.line;
  };
  const radios = [...document.querySelectorAll('input[name="playerClass"]')];
  const start = state.avatar && AVATARS[state.avatar] ? state.avatar : radios[0]?.value;
  radios.forEach((r) => {
    r.checked = r.value === start;
    on(r, 'change', () => { if (r.checked) { setAvatar(r.value); showClass(r.value); } });
  });
  showClass(start);

  const f = form.elements;
  const fields = ['firstName', 'lastName', 'email', 'password', 'confirmPassword'];
  const refresh = () => {
    const first = f.firstName.value.trim(), last = f.lastName.value.trim();
    $('[data-pp-name]').textContent = [first, last].filter(Boolean).join(' ') || 'New player';
    $('[data-pp-initials]').textContent = ((first[0] || '') + (last[0] || '')).toUpperCase() || '?';
    const done = fields.filter((n) => f[n].value.trim() && f[n].getAttribute('aria-invalid') !== 'true').length;
    const pct = Math.round((done / fields.length) * 100);
    $('[data-pp-xp]').style.width = pct + '%';
    $('[data-pp-xp-label]').textContent = pct + '%';
  };

  const bar = document.querySelector('[data-shield-bar]');
  const label = document.querySelector('[data-shield-label]');
  const LEVELS = ['none', 'paper', 'wood', 'iron', 'mythril'];
  const shield = () => {
    const v = f.password.value;
    let s = 0;
    if (v.length >= 8) s++;
    if (v.length >= 12) s++;
    if (/[a-z]/.test(v) && /[A-Z]/.test(v)) s++;
    if (/\d/.test(v) && /[^A-Za-z0-9]/.test(v)) s++;
    if (!v) s = 0;
    bar.style.width = (s / 4) * 100 + '%';
    bar.dataset.level = String(s);
    label.textContent = 'Shield: ' + LEVELS[s];
  };

  for (const n of fields) on(f[n], 'input', refresh);
  for (const n of fields) on(f[n], 'blur', refresh);
  on(f.password, 'input', shield);
  refresh(); shield();

  return () => { cleanups.forEach((fn) => fn()); unmountAuth(); };
}
