import {
  addTeamMember,
  deleteTeam,
  getEventCategory,
  getTeamDetails,
  getUserProfileDetails,
  registerForEvent,
  removeTeamMember,
  startTeamCheckout,
} from '../../lib/api/commerce';
import { ERP_CHECKOUT_URL, EXTRA_CHECKOUTS_OPEN } from '../../config/site';

/** An https URL from the backend, or the configured ERP page when the backend sends none (staging does). */
function paymentUrl(value) {
  for (const candidate of [value, ERP_CHECKOUT_URL]) {
    try {
      const url = new URL(candidate);
      if (url.protocol === 'https:') return url;
    } catch { /* try the next one */ }
  }
  return null;
}

const TEAM_STORE = 'ignus27:teams:';

function node(tag, className, text) {
  const element = document.createElement(tag);
  if (className) element.className = className;
  if (text !== undefined) element.textContent = text;
  return element;
}

function readStoredTeams(registrationCode) {
  try {
    const value = JSON.parse(sessionStorage.getItem(`${TEAM_STORE}${registrationCode}`) || '[]');
    if (!Array.isArray(value)) return [];
    return value.filter((team) => typeof team?.teamId === 'string' && typeof team?.eventName === 'string');
  } catch { return []; }
}

function writeStoredTeams(registrationCode, teams) {
  try {
    sessionStorage.setItem(`${TEAM_STORE}${registrationCode}`, JSON.stringify(teams));
    return true;
  } catch { return false; }
}

function errorMessage(result, subject) {
  if (result.status === 401) return { message: 'Sign in to continue.', link: ['/login/', 'Sign in'] };
  if (result.status === 402) return { message: 'A paid pass or payment is required before this action.', link: ['/passes/', 'View passes'] };
  if (result.status === 403) return subject === 'Team'
    ? { message: 'You do not have permission to view or change this team.' }
    : { message: 'Complete your profile before registering.', link: ['/profile/', 'Complete profile'] };
  if (result.status === 406) return { message: 'This account is already registered for this event.' };
  if (result.status === 409) return { message: result.message || 'This change conflicts with the current event or team state.' };
  if (result.status === 404) return { message: `${subject} was not found. Check the ID and try again.` };
  return { message: result.message || 'The service is unavailable right now.' };
}

function putStatus(target, message, link) {
  target.replaceChildren(document.createTextNode(message));
  target.setAttribute('role', 'alert');
  if (link) {
    const anchor = node('a', '', ` ${link[1]}`);
    anchor.href = link[0];
    target.append(anchor);
  }
}

async function loadProfileCode() {
  const result = await getUserProfileDetails();
  return result.ok && typeof result.data.registration_code === 'string' ? result.data.registration_code : null;
}

function createTeamManager(parent, initialTeamId, eventName) {
  const wrapper = node('section', 'team-manager panel-ink');
  wrapper.hidden = true;
  const title = node('h3', 'section-title', 'Team roster');
  const description = node('p', '', 'Use the Team ID returned by registration or a team ID shared with you. The server checks access before showing a roster.');
  const form = node('form', 'team-lookup');
  const label = node('label', 'field');
  const input = document.createElement('input');
  input.type = 'text';
  input.name = 'team_id';
  input.maxLength = 30;
  input.autocomplete = 'off';
  input.placeholder = ' ';
  input.value = initialTeamId || '';
  input.required = true;
  const labelText = node('span', '', 'Team ID');
  label.append(input, labelText);
  const openButton = node('button', 'btn btn-ghost', 'Open roster');
  openButton.type = 'submit';
  form.append(label, openButton);
  const saved = node('div', 'saved-teams');
  const status = node('p', 'team-status', 'Enter a team ID to view its roster.');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const roster = node('div', 'team-roster');
  wrapper.append(title, description, form, saved, status, roster);
  parent.append(wrapper);

  let profileCode = null;
  let activeTeamId = '';
  let activeTeam = null;
  let busy = false;

  async function ensureProfileCode() {
    if (profileCode) return profileCode;
    profileCode = await loadProfileCode();
    return profileCode;
  }

  function saveTeamId(teamId) {
    if (!profileCode) return false;
    const teams = readStoredTeams(profileCode).filter((team) => team.teamId !== teamId);
    teams.push({ teamId, eventName });
    return writeStoredTeams(profileCode, teams);
  }

  function addSavedTeamButtons() {
    if (!profileCode) return;
    const teams = readStoredTeams(profileCode);
    if (!teams.length) return;
    const heading = node('p', 'label', 'Saved team IDs for this account');
    const list = node('ul', 'saved-team-list');
    for (const team of teams) {
      const item = node('li');
      const button = node('button', 'btn btn-ghost', `${team.eventName}: ${team.teamId}`);
      button.type = 'button';
      button.addEventListener('click', () => { input.value = team.teamId; void openRoster(team.teamId); });
      item.append(button);
      list.append(item);
    }
    saved.replaceChildren(heading, list);
  }

  function removeSavedTeam(teamId) {
    if (!profileCode) return;
    const teams = readStoredTeams(profileCode).filter((team) => team.teamId !== teamId);
    writeStoredTeams(profileCode, teams);
    saved.replaceChildren();
    addSavedTeamButtons();
  }

  function clearRoster(message = '') {
    roster.replaceChildren();
    activeTeam = null;
    status.textContent = message;
    status.setAttribute('role', message ? 'status' : 'status');
  }

  function renderRoster(team) {
    activeTeam = team;
    activeTeamId = team.id;
    input.value = team.id;
    const heading = node('h4', '', 'Leader');
    const leader = node('p', '', `${team.leader.name} · ${team.leader.id}`);
    const membersTitle = node('h4', '', `Members (${team.members.length})`);
    const list = node('ul', 'team-member-list');
    for (const member of team.members) {
      const item = node('li');
      item.append(node('span', '', `${member.name} · ${member.id}`));
      if (profileCode && profileCode === team.leader.id) {
        const remove = node('button', 'btn btn-ghost', 'Remove');
        remove.type = 'button';
        remove.addEventListener('click', () => void updateMember('remove', member.id));
        item.append(remove);
      }
      list.append(item);
    }
    roster.replaceChildren(heading, leader, membersTitle, list);
    const payButton = node('button', 'btn btn-primary', EXTRA_CHECKOUTS_OPEN ? 'Pay team event fee' : 'Team payment opens soon');
    payButton.type = 'button';
    payButton.disabled = !EXTRA_CHECKOUTS_OPEN;
    payButton.addEventListener('click', () => void startTeamPayment(payButton));
    roster.append(payButton);
    if (profileCode && profileCode === team.leader.id) {
      const atCapacity = team.members.length + 1 >= team.max_team_size;
      const addForm = node('form', 'team-add-member');
      const addLabel = node('label', 'field');
      const memberInput = document.createElement('input');
      memberInput.type = 'text';
      memberInput.name = 'member';
      memberInput.maxLength = 20;
      memberInput.autocomplete = 'off';
      memberInput.placeholder = ' ';
      memberInput.required = true;
      addLabel.append(memberInput, node('span', '', 'Participant registration code'));
      const add = node('button', 'btn btn-primary', atCapacity ? 'Team full' : 'Add member');
      add.type = 'submit';
      add.disabled = atCapacity;
      addForm.append(addLabel, add);
      if (atCapacity) addForm.append(node('small', '', `Maximum team size: ${team.max_team_size}.`));
      addForm.addEventListener('submit', (event) => {
        event.preventDefault();
        void updateMember('add', memberInput.value.trim());
      });
      const deleteButton = node('button', 'btn btn-ghost', 'Delete team');
      deleteButton.type = 'button';
      deleteButton.addEventListener('click', () => void removeTeam());
      roster.append(addForm, deleteButton);
    } else if (profileCode) {
      roster.append(node('p', 'team-permission', 'Only the team leader can change this roster.'));
    }
  }

  async function startTeamPayment(button) {
    if (!EXTRA_CHECKOUTS_OPEN || !activeTeamId || busy) return;
    busy = true;
    button.disabled = true;
    button.textContent = 'Starting payment…';
    status.textContent = 'Creating a pending team payment…';
    try {
      const result = await startTeamCheckout(activeTeamId);
      if (!result.ok) {
        const error = errorMessage(result, 'Team payment');
        putStatus(status, error.message, error.link);
        button.disabled = false;
        button.textContent = 'Try team payment again';
        return;
      }
      const checkout = result.data;
      const redirect = paymentUrl(checkout?.redirect_url);
      if (!checkout || !Number.isFinite(checkout.amount_due) || typeof checkout.entity_id !== 'string'
        || typeof checkout.payment_for !== 'string' || typeof checkout.payment_ref !== 'string'
        || typeof checkout.expires_at !== 'string' || !redirect) {
        status.textContent = 'The payment service returned incomplete details. Team payment remains unconfirmed.';
        button.disabled = false;
        button.textContent = 'Try team payment again';
        return;
      }
      const amount = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(checkout.amount_due);
      putStatus(status, `Team payment pending · ${amount} · ${checkout.payment_for} · ${checkout.entity_id} · expires ${checkout.expires_at} · reference ${checkout.payment_ref}. `);
      const link = node('a', '', 'Open payment provider');
      link.href = redirect.href;
      link.target = '_blank';
      link.rel = 'noopener';
      status.append(link, document.createTextNode('. Payment stays pending until the backend confirms settlement.'));
      button.textContent = 'Payment pending';
    } catch {
      status.textContent = 'Could not start the team payment. Check your connection and try again.';
      button.disabled = false;
      button.textContent = 'Try team payment again';
    } finally {
      busy = false;
    }
  }

  async function openRoster(teamId) {
    const id = teamId.trim();
    if (!id || id.length > 30 || busy) {
      if (!id || id.length > 30) status.textContent = 'Enter a team ID up to 30 characters long.';
      return;
    }
    busy = true;
    status.textContent = 'Loading roster…';
    roster.replaceChildren();
    openButton.disabled = true;
    const result = await getTeamDetails(id);
    openButton.disabled = false;
    busy = false;
    if (!result.ok) {
      const error = errorMessage(result, 'Team');
      putStatus(status, error.message, error.link);
      return;
    }
    await ensureProfileCode();
    renderRoster(result.data);
    status.textContent = 'Roster loaded.';
  }

  async function updateMember(action, memberCode) {
    if (!activeTeam || busy) return;
    if (!memberCode || memberCode.length > 20) {
      status.textContent = 'Enter a registration code up to 20 characters long.';
      return;
    }
    busy = true;
    status.textContent = action === 'add' ? 'Adding member…' : 'Removing member…';
    const result = action === 'add'
      ? await addTeamMember(activeTeamId, memberCode)
      : await removeTeamMember(activeTeamId, memberCode);
    busy = false;
    if (!result.ok) {
      const error = errorMessage(result, 'Team');
      putStatus(status, error.message, error.link);
      return;
    }
    renderRoster(result.data.team);
    status.textContent = result.data.message || 'Roster updated.';
  }

  async function removeTeam() {
    if (!activeTeam || busy || !window.confirm(`Delete team ${activeTeam.id}? This may remove its event registration.`)) return;
    busy = true;
    status.textContent = 'Deleting team…';
    const result = await deleteTeam(activeTeamId);
    busy = false;
    if (!result.ok) {
      const error = errorMessage(result, 'Team');
      putStatus(status, error.message, error.link);
      return;
    }
    removeSavedTeam(activeTeamId);
    clearRoster(result.data.message || 'Team deleted.');
    input.value = '';
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void openRoster(input.value);
  });
  void ensureProfileCode().then(addSavedTeamButtons);
  if (initialTeamId) void openRoster(initialTeamId);

  return {
    element: wrapper,
    async remember(teamId) {
      await ensureProfileCode();
      const stored = saveTeamId(teamId);
      addSavedTeamButtons();
      input.value = teamId;
      status.replaceChildren(document.createTextNode(stored ? 'Team ID saved for this signed-in account: ' : 'Save this team ID for later: '));
      status.append(node('code', '', teamId));
      void openRoster(teamId);
      return stored;
    },
  };
}

/** Add a registration action only after the event's backend identity has been confirmed. */
export function mountRegistrationControl(root, eventName, liveEvent) {
  const cleanups = [];
  const listen = (element, event, callback) => {
    element.addEventListener(event, callback);
    cleanups.push(() => element.removeEventListener(event, callback));
  };
  const status = node('p', 'registration-status');
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  const actions = node('div', 'registration-actions');
  root.replaceChildren();
  if (!liveEvent?.live || !liveEvent?.category) {
    root.append(node('p', 'registration-unavailable', 'Registration is unavailable until this event mapping is confirmed.'), status);
  } else {
    const register = node('button', 'btn btn-primary', 'Register');
    register.type = 'button';
    const login = node('a', 'btn btn-ghost', 'Sign in');
    login.href = '/login/';
    login.hidden = true;
    const passes = node('a', 'btn btn-ghost', 'View passes');
    passes.href = '/passes/';
    passes.hidden = true;
    const profile = node('a', 'btn btn-ghost', 'Complete profile');
    profile.href = '/profile/';
    profile.hidden = true;
    actions.append(register, login, passes, profile);
    root.append(actions, status);
    let busy = false;
    listen(register, 'click', async () => {
      if (busy) return;
      busy = true;
      register.disabled = true;
      register.textContent = 'Registering…';
      status.textContent = 'Sending registration…';
      const result = await registerForEvent(liveEvent.live);
      if (!result.ok) {
        const error = errorMessage(result, 'Event');
        putStatus(status, error.message, error.link);
        login.hidden = result.status !== 401;
        passes.hidden = result.status !== 402;
        profile.hidden = result.status !== 403;
        if (result.status === 406) {
          register.textContent = 'Already registered';
          return;
        }
        busy = false;
        register.disabled = false;
        register.textContent = 'Try again';
        return;
      }
      const message = typeof result.data?.Message === 'string' ? result.data.Message : 'Registration received.';
      status.textContent = message;
      if (typeof result.data?.Team_ID === 'string' && result.data.Team_ID.trim()) {
        const saved = await manager.remember(result.data.Team_ID);
        status.textContent = saved
          ? 'Team registered. Its returned Team ID is saved for this account.'
          : 'Team registered. Save the returned Team ID shown below; account scoping was unavailable.';
        manager.element.hidden = false;
      } else {
        const refreshed = await getEventCategory(liveEvent.category);
        const event = refreshed.ok && Array.isArray(refreshed.data.events)
          ? refreshed.data.events.find((item) => item.name === liveEvent.live)
          : null;
        status.textContent = event?.is_registered
          ? 'Registration confirmed in the live event list.'
          : 'Registration was accepted, but the live event list has not confirmed it yet.';
      }
      register.textContent = 'Registered';
      register.disabled = true;
    });
  }

  const manage = node('button', 'btn btn-ghost team-toggle', 'Manage a team by ID');
  manage.type = 'button';
  const manager = createTeamManager(root, '', eventName || liveEvent?.live || '');
  manage.addEventListener('click', () => { manager.element.hidden = !manager.element.hidden; });
  root.insertBefore(manage, manager.element);

  return () => cleanups.forEach((remove) => remove());
}

/** Wire the registration slots rendered on /events/[slug]/. */
export function mountEventDetails() {
  const slots = [...document.querySelectorAll('[data-registration-controls]')];
  const cleanup = slots.map((slot) => {
    const name = slot.dataset.registrationName || '';
    const category = slot.dataset.registrationCategory || '';
    const mapped = name && category ? { live: name, category } : null;
    return mountRegistrationControl(slot, name, mapped);
  });
  return () => cleanup.forEach((remove) => remove());
}
