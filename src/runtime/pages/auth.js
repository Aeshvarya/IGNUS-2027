import { navigate } from 'astro:transitions/client';
import { submitAccount, ACCOUNTS_CLOSED_MESSAGE } from '../../lib/api';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_FILE = 5 * 1024 * 1024;
const NEXT = { signup: '/profile/', login: '/', profile: '/events/' };
const DONE = { signup: 'Account created. Next: your player profile.', login: 'Welcome back, player.', profile: 'Profile saved. You are in the circle.' };

/** Login / sign-up / profile forms: inline validation, then submit through the backend seam. */
export function mountAuth() {
  const form = document.querySelector('[data-auth-form]');
  if (!form) return () => {};
  const action = form.dataset.authForm;
  const msg = form.querySelector('[data-auth-msg]');
  const btn = form.querySelector('button[type="submit"]');
  const cleanups = [];
  const on = (el, ev, fn) => { el.addEventListener(ev, fn); cleanups.push(() => el.removeEventListener(ev, fn)); };

  const say = (text, kind) => { msg.hidden = !text; msg.textContent = text || ''; msg.className = `auth-msg${kind ? ` is-${kind}` : ''}`; };
  const errEl = (input) => input.closest('.field')?.querySelector('.field-err') || form.querySelector(`[data-err-for="${input.name}"]`);

  function check(input) {
    const v = input.type === 'file' ? input.files : input.value.trim();
    let e = '';
    if (input.required && (input.type === 'file' ? !v.length : !v)) e = input.type === 'file' ? 'Please upload a file.' : 'This field is required.';
    else if (input.type === 'email' && v && !EMAIL.test(v)) e = 'Enter a valid email address.';
    else if (input.minLength > 0 && v && v.length < input.minLength) e = `Use at least ${input.minLength} characters.`;
    else if (input.dataset.match && v !== form.elements[input.dataset.match].value) e = 'Passwords do not match.';
    else if (input.pattern && v && !new RegExp(`^(?:${input.pattern})$`).test(v)) e = 'Enter a valid phone number.';
    else if (input.type === 'file' && v.length) {
      const f = v[0];
      if (f.size > MAX_FILE) e = 'File is larger than 5 MB.';
      else if (!/^image\/|application\/pdf/.test(f.type)) e = 'Upload an image or a PDF.';
    }
    const err = errEl(input);
    if (err) err.textContent = e;
    input.closest('.field')?.classList.toggle('has-error', !!e);
    input.setAttribute('aria-invalid', e ? 'true' : 'false');
    return !e;
  }

  const inputs = [...form.querySelectorAll('input, select')];
  for (const input of inputs) {
    on(input, input.type === 'file' || input.tagName === 'SELECT' ? 'change' : 'blur', () => check(input));
    if (input.type === 'file') on(input, 'change', () => {
      const name = input.closest('.field').querySelector('[data-file-name]');
      if (name) name.textContent = input.files[0]?.name || 'No file chosen';
    });
  }

  on(form, 'submit', async (e) => {
    e.preventDefault();
    say('');
    const bad = inputs.filter((i) => !check(i));
    if (bad.length) { bad[0].focus(); say('Fix the highlighted fields.', 'error'); return; }
    btn.setAttribute('aria-busy', 'true'); btn.disabled = true;
    let body;
    if (action === 'profile') body = new FormData(form);
    else { body = Object.fromEntries(new FormData(form)); delete body.confirmPassword; }
    const res = await submitAccount(action, body);
    btn.removeAttribute('aria-busy'); btn.disabled = false;
    if (!res.ok) { say(res.error, res.error === ACCOUNTS_CLOSED_MESSAGE ? '' : 'error'); return; }
    say(DONE[action], 'ok');
    setTimeout(() => navigate(NEXT[action]), 900);
  });

  const google = document.querySelector('[data-google]');
  if (google && google.getAttribute('href') === '#') on(google, 'click', (e) => { e.preventDefault(); say(ACCOUNTS_CLOSED_MESSAGE); });

  return () => cleanups.forEach((f) => f());
}
