import { navigate } from 'astro:transitions/client';
import { register, verifyEmail, resendVerification, login, forgotPassword, resetPassword, createProfile, uploadDocument, sessionHints } from '../../lib/api/accounts';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MAX_FILE = 5 * 1024 * 1024;
const FILE_TYPES = /^(image\/(jpeg|png|webp)|application\/pdf)$/;
const DONE = { signup: 'Verification code sent.', 'verify-email': 'Email verified.', login: 'Welcome back, player.', profile: 'Profile saved. You are in the circle.' };
/** Profile file inputs and the document kind the backend stores them as. */
const DOCUMENTS = [['govtId', 'govt_id'], ['collegeId', 'college_id']];

/** Indian mobile numbers, as the backend stores them: exactly 10 digits, no +91 or leading 0. */
export function normalizePhone(raw) {
  let d = String(raw || '').replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}

/** Login / sign-up / profile forms: inline validation, then the matching backend calls. */
export function mountAuth() {
  const form = document.querySelector('[data-auth-form]');
  if (!form) return () => {};
  const action = form.dataset.authForm;
  const msg = form.querySelector('[data-auth-msg]');
  const btn = form.querySelector('button[type="submit"]');
  const cleanups = [];
  let resetToken = null;
  const on = (el, ev, fn) => { el.addEventListener(ev, fn); cleanups.push(() => el.removeEventListener(ev, fn)); };

  const say = (text, kind) => { msg.hidden = !text; msg.textContent = text || ''; msg.className = `auth-msg${kind ? ` is-${kind}` : ''}`; };
  const errEl = (input) => input.closest('.field')?.querySelector('.field-err') || form.querySelector(`[data-err-for="${input.name}"]`);

  function check(input) {
    const v = input.type === 'file' ? input.files : input.type === 'password' ? input.value : input.value.trim();
    let e = '';
    if (input.required && (input.type === 'file' ? !v.length : !v)) e = input.type === 'file' ? 'Please upload a file.' : 'This field is required.';
    else if (input.type === 'email' && v && !EMAIL.test(v)) e = 'Enter a valid email address.';
    else if (input.minLength > 0 && v && v.length < input.minLength) e = `Use at least ${input.minLength} characters.`;
    else if (input.name === 'code' && !/^\d{6}$/.test(v)) e = 'Enter the 6-digit code.';
    else if (input.dataset.match && v !== form.elements[input.dataset.match].value) e = 'Passwords do not match.';
    else if (input.type === 'tel' && v && normalizePhone(v).length !== 10) e = 'Enter a 10-digit mobile number.';
    else if (input.type === 'file' && v.length) {
      const f = v[0];
      if (f.size > MAX_FILE) e = 'File is larger than 5 MB.';
      else if (!FILE_TYPES.test(f.type)) e = 'Upload a JPEG, PNG or WebP image, or a PDF.';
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

  const value = (name) => String(form.elements[name]?.value || '').trim();

  /** Runs the backend calls for this form. Returns where to go next, or an error text. */
  async function submit() {
    if (action === 'signup') {
      const r = await register({ email: value('email'), password: form.elements.password.value, first_name: value('firstName'), last_name: value('lastName') });
      return r.ok ? { next: '/verify-email/' } : { error: r.message };
    }
    if (action === 'verify-email') {
      const r = await verifyEmail(value('code'));
      return r.ok ? { next: r.data.profile_complete ? '/me/' : '/profile/' } : { error: r.message };
    }
    if (action === 'login') {
      const r = await login({ email: value('email'), password: form.elements.password.value });
      return r.ok ? { next: r.data.profile_complete ? '/me/' : '/profile/' } : { error: r.message };
    }
    if (action === 'forgot-password') {
      const r = await forgotPassword(value('email'));
      return r.ok ? { message: r.data.message } : { error: r.message };
    }
    if (action === 'reset-password') {
      const r = await resetPassword(resetToken, form.elements.password.value);
      return r.ok ? { next: '/login/', message: r.data.message } : { error: r.message };
    }
    // profile: save the details, then each document in its own request (keeps every request small).
    const body = {
      phone: normalizePhone(value('phone')), college: value('college'), city: value('city'), state: value('state'),
      gender: value('gender') || undefined, current_year: value('current_year') || undefined,
      referral_code: value('referralCode') || undefined,
    };
    const r = await createProfile(body);
    // PROFILE_EXISTS: saved on an earlier try whose upload failed, so carry on with the documents.
    if (!r.ok && r.code !== 'PROFILE_EXISTS') return { error: r.message };
    for (const [name, kind] of DOCUMENTS) {
      const file = form.elements[name]?.files?.[0];
      if (!file) continue;
      say(`Uploading ${kind === 'govt_id' ? 'Govt. ID' : 'College ID'}…`);
      const u = await uploadDocument(kind, file);
      if (!u.ok) return { error: `Profile saved, but the ${kind === 'govt_id' ? 'Govt. ID' : 'College ID'} upload failed: ${u.message}` };
    }
    return { next: '/me/' };
  }

  const resend = form.querySelector('[data-auth-resend]');
  const busy = (active) => {
    btn.disabled = active || (action === 'reset-password' && !resetToken);
    if (resend) resend.disabled = active;
    form.toggleAttribute('aria-busy', active);
  };

  if (resend) on(resend, 'click', async () => {
    busy(true);
    say('Sending a new code…');
    const result = await resendVerification();
    busy(false);
    if (!result.ok) { say(result.message, 'error'); return; }
    form.elements.code.value = '';
    form.elements.code.focus();
    say('A new verification code was sent.', 'ok');
  });

  on(form, 'submit', async (e) => {
    e.preventDefault();
    if (btn.disabled) return;
    say('');
    const bad = inputs.filter((i) => !check(i));
    if (bad.length) { bad[0].focus(); say('Fix the highlighted fields.', 'error'); return; }
    busy(true);
    const res = await submit();
    if (res.error) { busy(false); say(res.error, 'error'); return; }
    say(res.message || DONE[action], 'ok');
    if (res.next) {
      if (action === 'reset-password') history.replaceState(history.state, '', location.pathname + location.search);
      const timer = setTimeout(() => navigate(res.next), 900);
      cleanups.push(() => clearTimeout(timer));
    } else {
      busy(false);
    }
  });

  if (action === 'reset-password') {
    const readResetLink = () => {
      resetToken = new URLSearchParams(location.hash.slice(1)).get('token');
      if (form.hasAttribute('aria-busy')) return;
      btn.disabled = !resetToken;
      say(resetToken ? '' : 'Open the link in your password reset email or request a new link.', resetToken ? '' : 'error');
    };
    readResetLink();
    on(window, 'hashchange', readResetLink);
  }

  if (action === 'profile' && !sessionHints().loggedIn) say('Sign in first, then complete your profile here.', 'error');

  if (action === 'login' && new URLSearchParams(window.location.search).get('google') === 'failed') {
    say('Google sign-in could not be completed. Try again or sign in with your email and password.', 'error');
  }

  return () => cleanups.forEach((f) => f());
}
