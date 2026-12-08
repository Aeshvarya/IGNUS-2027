import { request, WAKING_MESSAGE } from '../../lib/api/http';

const el = (tag, cls, text) => { const n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; };
const link = (href, text, cls = 'btn btn-primary') => { const a = el('a', cls, text); a.href = href; return a; };

/** Field rules from the API handoff (interest form). Returns field → message for every invalid field. */
function validate(v) {
  const err = {};
  if (!v.full_name.trim()) err.full_name = 'Enter your name.';
  else if (v.full_name.trim().length > 50) err.full_name = 'At most 50 characters.';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.email.trim())) err.email = 'Enter a valid email.';
  if (!/^\d{10}$/.test(v.phone_number)) err.phone_number = 'Exactly 10 digits, no spaces or +91.';
  if (!v.college.trim()) err.college = 'Enter your college.';
  else if (v.college.trim().length > 100) err.college = 'At most 100 characters.';
  if (!v.city.trim()) err.city = 'Enter your city.';
  else if (v.city.trim().length > 50) err.city = 'At most 50 characters.';
  if (!/^\d{2}$/.test(v.college_state)) err.college_state = 'Choose a state.';
  if (!/^[1-6]$/.test(v.current_year)) err.current_year = 'Choose a year.';
  return err;
}

/** Campus Ambassador: interest form for anyone, enrolment + referral count for signed-in players. */
export function mountCa() {
  const form = document.querySelector('[data-ca-interest]');
  const text = document.querySelector('[data-ca-account-text]');
  const actions = document.querySelector('[data-ca-account-actions]');
  if (!form || !text || !actions) return () => {};
  let gone = false, busy = false;
  const msg = form.querySelector('[data-ca-msg]');

  const say = (t, ...nodes) => { if (gone) return; text.textContent = t; actions.replaceChildren(...nodes); };

  /** The CA view: referral code (the Ignus ID) and the referral count. */
  async function showCa(code) {
    say(code ? `You are an IGNUS Campus Ambassador. Your referral code is ${code}. Friends enter it when they create their profile.` : 'You are an IGNUS Campus Ambassador.');
    const r = await request('/api/accounts/ca/referrals/', { session: true });
    if (gone) return;
    const count = el('p', 'ca-count');
    count.textContent = r.ok ? `${r.data.referrals} referral${r.data.referrals === 1 ? '' : 's'} with accommodation so far` : 'Referral count unavailable right now.';
    actions.replaceChildren(count);
  }

  async function enrol(button) {
    button.disabled = true;
    const r = await request('/api/accounts/ca-register/', { method: 'POST', session: true });
    if (gone) return;
    if (r.ok) return showCa(r.data.ignus_id);
    if (r.code === 'CA_EXISTS') return showCa(await myCode());
    button.disabled = false;
    if (r.code === 'CA_INELIGIBLE') return say('The ambassador programme is for students of colleges other than IIT Jodhpur, with a completed profile.');
    say(r.message, button);
  }

  async function myCode() {
    const p = await request('/api/accounts/user-profile-details/', { session: true });
    return p.ok ? p.data.registration_code : '';
  }

  async function loadAccount() {
    const u = await request('/api/accounts/user-details/', { session: true, onSlow: () => say(WAKING_MESSAGE) });
    if (gone) return;
    if (!u.ok) {
      if (u.status === 401 || u.status === 403) return say('Sign in to enrol as an ambassador with your IGNUS account.', link('/login/', 'Sign in'), link('/signup/', 'Create an account', 'btn btn-ghost'));
      const retry = el('button', 'btn btn-ghost', 'Try again');
      retry.type = 'button';
      retry.addEventListener('click', () => { say('Checking whether you are signed in…'); loadAccount(); });
      return say(`Could not check your account. ${u.message}`, retry);
    }
    if (!u.data.profile_complete) return say(`Hi ${u.data.first_name}. Finish your profile first, then come back to enrol.`, link('/profile/', 'Complete your profile'));
    const r = await request('/api/accounts/ca/referrals/', { session: true });
    if (gone) return;
    if (r.ok) return showCa(await myCode());
    const b = el('button', 'btn btn-primary', 'Enrol as an ambassador');
    b.type = 'button';
    b.addEventListener('click', () => enrol(b));
    say(`Hi ${u.data.first_name}. Enrol with your IGNUS account. Your Ignus ID becomes your referral code.`, b);
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (busy) return;
    const v = Object.fromEntries(new FormData(form));
    for (const k of ['full_name', 'email', 'phone_number', 'college', 'city', 'college_state', 'current_year']) v[k] = String(v[k] ?? '');
    const err = validate(v);
    form.querySelectorAll('.field').forEach((f) => {
      const name = f.querySelector('input, select')?.name;
      f.classList.toggle('has-error', Boolean(err[name]));
      f.querySelector('.field-err').textContent = err[name] || '';
    });
    if (Object.keys(err).length) { msg.textContent = ''; return; }

    busy = true;
    const button = form.querySelector('[type="submit"]');
    button.disabled = true;
    msg.textContent = 'Sending…';
    const r = await request('/api/accounts/ca-pre-register/', {
      method: 'POST',
      onSlow: () => { if (!gone) msg.textContent = WAKING_MESSAGE; },
      body: {
        city: v.city.trim(), full_name: v.full_name.trim(), email: v.email.trim(), phone_number: v.phone_number,
        college: v.college.trim(), college_state: v.college_state, current_year: v.current_year,
      },
    });
    busy = false;
    if (gone) return;
    button.disabled = false;
    if (r.ok) {
      form.reset();
      msg.textContent = 'Thanks! The IGNUS team will get in touch with you.';
    } else {
      msg.textContent = r.message;
    }
  }

  form.addEventListener('submit', onSubmit);
  loadAccount();
  return () => { gone = true; form.removeEventListener('submit', onSubmit); };
}
