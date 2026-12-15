import { mountAuth } from './auth.js';
import { state, setAvatar } from '../state.js';
import { AVATARS, AVATAR_KEYS } from '../../config/site.js';
import { mountAvatarArt } from '../avatar-art.js';

/**
 * Sign-up and sign-in pages: the shared auth form, plus the game extras.
 * - Player pass: your class's avatar art (summoned in when you pick a class), name, initials and class
 *   update as you type; the XP bar fills with the form.
 *   Sign-up shows the name you enter; sign-in shows the handle from your email.
 * - Class picker (sign-up only): the same avatar the home page sets, saved locally, not sent to the backend.
 * - Shield meter (sign-up only): a rough password-strength hint.
 */
export function mountQuest() {
  const unmountAuth = mountAuth();
  const pass = document.querySelector('[data-ppass]');
  const form = document.querySelector('[data-auth-form]');
  if (!pass || !form) return unmountAuth;
  const isSignup = form.dataset.authForm === 'signup';
  const $ = (s) => pass.querySelector(s);
  const cleanups = [];
  const on = (el, ev, fn) => { el.addEventListener(ev, fn); cleanups.push(() => el.removeEventListener(ev, fn)); };

  const art = mountAvatarArt(pass.querySelector('[data-art]'));
  const showClass = (key) => {
    const a = AVATARS[key];
    if (!a) return;
    art.show(key);
    pass.style.setProperty('--cls', a.color);
    $('[data-pp-class]').textContent = a.name;
    $('[data-pp-line]').textContent = a.line;
  };
  const radios = [...document.querySelectorAll('input[name="playerClass"]')];
  const start = state.avatar && AVATARS[state.avatar] ? state.avatar : AVATAR_KEYS[0];
  radios.forEach((r) => {
    r.checked = r.value === start;
    on(r, 'change', () => { if (r.checked) { setAvatar(r.value); showClass(r.value); } });
  });
  showClass(start);

  const f = form.elements;
  const fields = [...form.querySelectorAll('input[name]')].map((i) => i.name);
  const fallbackName = $('[data-pp-name]').textContent;
  const refresh = () => {
    let name = '', initials = '';
    if (isSignup) {
      const first = f.firstName.value.trim(), last = f.lastName.value.trim();
      name = [first, last].filter(Boolean).join(' ');
      initials = (first[0] || '') + (last[0] || '');
    } else {
      name = f.email.value.trim().split('@')[0];
      initials = name.replace(/[^a-z0-9]/gi, '').slice(0, 2);
    }
    $('[data-pp-name]').textContent = name || fallbackName;
    pass.classList.toggle('long-name', name.length > 11);
    $('[data-pp-initials]').textContent = initials.toUpperCase() || '?';
    const done = fields.filter((n) => f[n].value.trim() && f[n].getAttribute('aria-invalid') !== 'true').length;
    const pct = Math.round((done / fields.length) * 100);
    $('[data-pp-xp]').style.width = pct + '%';
    $('[data-pp-xp-label]').textContent = pct + '%';
    pass.classList.toggle('is-ready', pct === 100);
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

  for (const n of fields) { on(f[n], 'input', refresh); on(f[n], 'blur', refresh); }
  if (bar && label) { on(f.password, 'input', shield); shield(); }
  refresh();

  // show / hide password
  document.querySelectorAll('[data-peek]').forEach((btn) => {
    const input = f[btn.dataset.peek];
    on(btn, 'click', () => {
      const show = input.type === 'password';
      input.type = show ? 'text' : 'password';
      btn.setAttribute('aria-pressed', String(show));
      btn.textContent = show ? 'Hide' : 'Show';
    });
  });

  return () => { cleanups.forEach((fn) => fn()); art.destroy(); unmountAuth(); };
}
