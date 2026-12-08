import { navigate } from 'astro:transitions/client';
import { register, login, setUser, loadUser, hasSessionHint, errorMessage, ACCOUNTS_CLOSED_MESSAGE, hasBackend, submitAccount } from '../../lib/api';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const utf8Bytes = (s) => new TextEncoder().encode(s).length;
/** Where a signed-in player belongs: profile first, then the dashboard. */
export const homeFor = (user) => (user.profile_complete ? '/me/' : '/profile/');

/**
 * Shared form plumbing for login, sign-up and profile: inline validation that mirrors the backend's
 * limits (it rejects bad fields without naming them), a status line, and a busy submit button.
 *
 * Field rules come from attributes: required, type=email, minlength, maxlength, data-maxbytes,
 * data-match (another field), pattern + data-pattern-msg.
 */
export function bindForm(form) {
  const msg = form.querySelector('[data-auth-msg]');
  const btn = form.querySelector('button[type="submit"]');
  const cleanups = [];
  const on = (el, ev, fn, opts) => { el.addEventListener(ev, fn, opts); cleanups.push(() => el.removeEventListener(ev, fn, opts)); };

  const say = (text, kind) => {
    if (!msg) return;
    msg.hidden = !text;
    msg.textContent = text || '';
    msg.className = `auth-msg${kind ? ` is-${kind}` : ''}`;
  };
  const errEl = (input) => input.closest('.field')?.querySelector('.field-err') || form.querySelector(`[data-err-for="${input.name}"]`);

  function check(input) {
    if (input.disabled || input.type === 'radio') return true;
    const v = input.value.trim();
    let e = '';
    if (input.required && !v) e = 'This field is required.';
    else if (input.type === 'email' && v && !EMAIL.test(v)) e = 'Enter a valid email address.';
    else if (input.minLength > 0 && v && v.length < input.minLength) e = `Use at least ${input.minLength} characters.`;
    else if (input.maxLength > 0 && v.length > input.maxLength) e = `Use at most ${input.maxLength} characters.`;
    else if (input.dataset.maxbytes && utf8Bytes(input.value) > Number(input.dataset.maxbytes)) e = 'That password is too long.';
    else if (input.dataset.match && input.value !== form.elements[input.dataset.match].value) e = 'Passwords do not match.';
    else if (input.pattern && v && !new RegExp(`^(?:${input.pattern})$`).test(v)) e = input.dataset.patternMsg || 'Check this field.';
    const err = errEl(input);
    if (err) err.textContent = e;
    input.closest('.field')?.classList.toggle('has-error', !!e);
    input.setAttribute('aria-invalid', e ? 'true' : 'false');
    return !e;
  }

  const inputs = () => [...form.querySelectorAll('input[name], select[name]')];
  for (const input of inputs()) on(input, input.tagName === 'SELECT' ? 'change' : 'blur', () => check(input));

  /** Validates everything; focuses the first bad field. */
  function valid() {
    const bad = inputs().filter((i) => !check(i));
    if (bad.length) { bad[0].focus(); say('Fix the highlighted fields.', 'error'); return false; }
    return true;
  }

  function busy(on) {
    if (!btn) return;
    btn.disabled = on;
    if (on) btn.setAttribute('aria-busy', 'true'); else btn.removeAttribute('aria-busy');
  }

  const values = () => Object.fromEntries([...new FormData(form)].map(([k, v]) => [k, String(v)]));

  return { on, say, check, valid, busy, values, destroy: () => cleanups.forEach((f) => f()) };
}

/** Login and sign-up. The profile form still uses the old path until it gets its own module. */
export function mountAuth() {
  const form = document.querySelector('[data-auth-form]');
  if (!form) return () => {};
  const action = form.dataset.authForm;
  const f = bindForm(form);
  let alive = true;

  // already signed in: skip the form
  if (action !== 'profile' && hasSessionHint()) {
    loadUser().then((u) => { if (alive && u) navigate(homeFor(u)); }).catch(() => {});
  }

  f.on(form, 'submit', async (e) => {
    e.preventDefault();
    f.say('');
    if (!f.valid()) return;
    if (!hasBackend) { f.say(ACCOUNTS_CLOSED_MESSAGE); return; }
    if (action === 'profile') { // temporary: replaced by runtime/pages/profile.js
      f.busy(true);
      const res = await submitAccount('profile', new FormData(form));
      f.say(res.ok ? 'Profile saved.' : res.error, res.ok ? 'ok' : res.error === ACCOUNTS_CLOSED_MESSAGE ? '' : 'error');
      f.busy(false);
      return;
    }
    const v = f.values();
    f.busy(true);
    try {
      const user = action === 'signup'
        ? await register({ email: v.email.trim(), password: v.password, first_name: v.firstName.trim(), last_name: v.lastName.trim() })
        : await login({ email: v.email.trim(), password: v.password });
      setUser(user);
      f.say(action === 'signup' ? 'Account created. Next: your player profile.' : `Welcome back, ${user.first_name}.`, 'ok');
      setTimeout(() => { if (alive) navigate(homeFor(user)); }, 700);
    } catch (err) {
      f.say(errorMessage(err, action === 'signup' ? 'signup' : 'login'), 'error');
      f.busy(false);
    }
  });

  // Google: a full-page redirect through the API. Without a backend, explain instead.
  const google = document.querySelector('[data-google]');
  if (google && google.getAttribute('href') === '#') f.on(google, 'click', (e) => { e.preventDefault(); f.say(ACCOUNTS_CLOSED_MESSAGE); });

  return () => { alive = false; f.destroy(); };
}
