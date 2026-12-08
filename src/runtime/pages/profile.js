import { navigate } from 'astro:transitions/client';
import {
  ApiError, hasBackend, loadUser, setUser, getUser, getProfile, createProfile, updateProfile, deleteAccount,
  toCreateProfileBody, toUpdateProfileBody, errorMessage, ACCOUNTS_CLOSED_MESSAGE,
} from '../../lib/api';
import { bindForm } from './auth.js';

/**
 * /profile/: step 2 of sign-up (create) and later the place to edit details or delete the account.
 * - create: POST user-profile/ → Ignus ID, then /me/. PROFILE_EXISTS switches to edit.
 * - edit:   prefilled from user-details + user-profile-details; PATCH update-profile/ sends only changes.
 * Year and referral exist only on create: the update endpoint has no field for them.
 */
export function mountProfile() {
  const form = document.querySelector('[data-auth-form="profile"]');
  if (!form) return () => {};
  const $ = (s) => document.querySelector(s);
  const loading = $('[data-profile-loading]');
  const fields = $('[data-profile-fields]');
  const idBox = $('[data-profile-id]');
  const delForm = $('[data-delete-form]');
  const delMsg = $('[data-delete-msg]');
  const f = bindForm(form);
  let alive = true;
  let mode = 'create';
  let user = null;
  let before = {};

  const status = (text, retry) => {
    loading.hidden = !text;
    loading.replaceChildren(text || '');
    if (retry) {
      const b = Object.assign(document.createElement('button'), { type: 'button', className: 'auth-btn', textContent: 'Try again' });
      b.style.marginTop = '.6rem';
      b.addEventListener('click', load, { once: true });
      loading.append(document.createElement('br'), b);
    }
    fields.hidden = !!text;
  };

  const showId = (code) => {
    idBox.hidden = !code;
    $('[data-profile-id-value]').textContent = code || '';
  };

  const fieldError = (name, text) => {
    const input = form.elements[name];
    const field = input?.closest('.field');
    if (!field) return;
    field.classList.add('has-error');
    input.setAttribute('aria-invalid', 'true');
    field.querySelector('.field-err').textContent = text;
    input.focus();
  };

  const setValue = (name, value) => {
    const el = form.elements[name];
    if (!el) return;
    const v = value ?? '';
    // keep a value the API sent even if our list does not know it yet
    if (el.tagName === 'SELECT' && v && ![...el.options].some((o) => o.value === v)) el.add(new Option(v, v));
    el.value = v;
  };

  function setMode(next) {
    mode = next;
    const edit = mode === 'edit';
    document.querySelectorAll('[data-edit-only]').forEach((el) => { el.hidden = !edit; });
    document.querySelectorAll('[data-create-only]').forEach((el) => { el.hidden = edit; });
    form.querySelectorAll('[data-create-only] input, [data-create-only] select').forEach((el) => { el.disabled = edit; });
    const first = form.elements.firstName;
    first.disabled = !edit;
    first.required = edit;
    const step = document.querySelector('.auth-step');
    if (step) step.textContent = edit ? 'Your account' : 'Step 2 of 2';
    delForm.hidden = !edit;
  }

  async function fillEdit() {
    const [u, p] = await Promise.all([getUser(), getProfile()]);
    user = u;
    setUser(u);
    setValue('firstName', u.first_name);
    setValue('phone', p.phone);
    setValue('city', p.city);
    setValue('state', p.state);
    setValue('college', p.college);
    setValue('gender', p.gender || '');
    showId(p.registration_code);
    before = f.values();
  }

  async function load() {
    if (!hasBackend) { setMode('create'); status(''); return; } // the form still shows; submit explains
    status('Loading your profile…');
    try {
      user = await loadUser({ force: true });
      if (!alive) return;
      if (!user) { status('Log in to set up your profile. Taking you there…'); setTimeout(() => alive && navigate('/login/'), 900); return; }
      if (user.profile_complete) {
        setMode('edit');
        try { await fillEdit(); } catch (e) {
          if (!(e instanceof ApiError && e.status === 404)) throw e;
          setMode('create'); // flag said complete but there is no profile row: let them create it
        }
      } else setMode('create');
      if (alive) status('');
    } catch (e) {
      if (alive) status(errorMessage(e, 'load'), true);
    }
  }

  f.on(form, 'submit', async (e) => {
    e.preventDefault();
    f.say('');
    if (!f.valid()) return;
    if (!hasBackend) { f.say(ACCOUNTS_CLOSED_MESSAGE); return; }
    const v = f.values();
    f.busy(true);
    try {
      if (mode === 'create') {
        const body = toCreateProfileBody(v);
        const { registration_code } = await createProfile(body);
        showId(registration_code);
        setUser({ ...user, profile_complete: true, city: body.city, state: body.state });
        f.say(`Profile saved. Your Ignus ID is ${registration_code}.`, 'ok');
        setTimeout(() => alive && navigate('/me/'), 1400);
        return; // stay busy until we leave
      }
      const body = toUpdateProfileBody(v, before);
      if (!Object.keys(body).length) { f.say('Nothing changed.'); f.busy(false); return; }
      await updateProfile(body);
      await fillEdit(); // read it back so the form shows what the server stored
      f.say('Saved.', 'ok');
    } catch (err) {
      if (err instanceof ApiError && err.code === 'PROFILE_EXISTS') {
        setMode('edit');
        try { await fillEdit(); } catch { /* the message below still applies */ }
        f.say('Your profile already exists, so here it is to edit.', 'ok');
      } else {
        f.say(errorMessage(err, mode === 'create' ? 'profile' : 'update'), 'error');
        if (err instanceof ApiError && err.code === 'INVALID_STATE') fieldError('state', 'Not accepted. Pick another state.');
        if (err instanceof ApiError && err.code === 'INVALID_REFERRAL') fieldError('referralCode', 'Not a campus ambassador code.');
      }
    }
    f.busy(false);
  });

  // delete account: typed confirmation, then home
  const delSay = (text, kind) => { delMsg.hidden = !text; delMsg.textContent = text || ''; delMsg.className = `auth-msg${kind ? ` is-${kind}` : ''}`; };
  f.on(delForm, 'submit', async (e) => {
    e.preventDefault();
    if (delForm.elements.confirm.value.trim() !== 'DELETE') { delSay('Type DELETE (in capitals) to confirm.', 'error'); return; }
    const btn = delForm.querySelector('button[type="submit"]');
    btn.disabled = true;
    delSay('Deleting your account…');
    try {
      await deleteAccount();
      setUser(null);
      delSay('Your account has been deleted.', 'ok');
      setTimeout(() => alive && navigate('/'), 1000);
    } catch (err) {
      delSay(errorMessage(err, 'delete'), 'error');
      btn.disabled = false;
    }
  });

  load();
  return () => { alive = false; f.destroy(); };
}
