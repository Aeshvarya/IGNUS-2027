import { getMe } from '../../lib/api/accounts';
import {
  inviteTeamMember,
  deleteTeam,
  getEventCategory,
  getTeamDetails,
  getUserProfileDetails,
  registerForEvent,
  removeTeamMember,
  startTeamCheckout,
} from '../../lib/api/commerce';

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
  if (result.code === 'PRONITE_FINAL_DAY_ONLY') return { message: 'Your Pronite pass covers events on 31 January.', link: ['/passes/', 'View passes'] };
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

function createTeamManager(parent, eventName, minimumTeamSize, onDeleted) {
  const wrapper = node('section', 'team-manager panel-ink');
  wrapper.hidden = true;
  const title = node('h3', 'section-title', 'Team roster');
  const description = node('p', '', 'Enter your Team ID to open your roster.');
  const form = node('form', 'team-lookup');
  const label = node('label', 'team-field');
  const input = document.createElement('input');
  input.type = 'text';
  input.name = 'team_id';
  input.maxLength = 30;
  input.autocomplete = 'off';
  input.placeholder = ' ';
  input.required = true;
  const labelText = node('span', '', 'Team ID');
  label.append(labelText, input);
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
    const teams = readStoredTeams(profileCode).filter((team) => team.eventName === eventName);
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

  function renderRoster(team, checkout) {
    activeTeam = team;
    activeTeamId = team.id;
    input.value = team.id;
    const identifier = node('p', 'team-identifier', `Team ID ${team.id}`);
    const heading = node('h4', '', 'Leader');
    const leader = node('p', '', `${team.leader.name} · ${team.leader.id}`);
    const membersTitle = node('h4', '', `Members (${team.members.length})`);
    const rosterLocked = team.payment_pending || team.paid;
    const list = node('ul', 'team-member-list');
    for (const member of team.members) {
      const item = node('li');
      item.append(node('span', '', `${member.name} · ${member.id}`));
      if (profileCode && profileCode === team.leader.id) {
        const remove = node('button', 'btn btn-ghost', 'Remove');
        remove.type = 'button';
        remove.disabled = rosterLocked;
        remove.addEventListener('click', () => void updateMember('remove', member.id));
        item.append(remove);
      }
      list.append(item);
    }
    form.hidden = description.hidden = saved.hidden = true;
    roster.replaceChildren(identifier, heading, leader, membersTitle, list);
    if (profileCode && profileCode === team.leader.id) {
      const atCapacity = team.members.length + 1 >= team.max_team_size;
      const addForm = node('form', 'team-add-member');
      const addLabel = node('label', 'team-field');
      const memberInput = document.createElement('input');
      memberInput.type = 'text';
      memberInput.name = 'member';
      memberInput.maxLength = 20;
      memberInput.autocomplete = 'off';
      memberInput.placeholder = ' ';
      memberInput.required = true;
      addLabel.append(node('span', '', 'Participant registration code'), memberInput);
      const add = node('button', 'btn btn-primary', atCapacity ? 'Team full' : 'Send invitation');
      add.type = 'submit';
      add.disabled = atCapacity || rosterLocked;
      addForm.append(addLabel, add);
      if (atCapacity) addForm.append(node('small', '', `Maximum team size: ${team.max_team_size}.`));
      else addForm.append(node('small', '', 'The participant must accept the invitation in My Profile before joining.'));
      addForm.addEventListener('submit', (event) => {
        event.preventDefault();
        void updateMember('invite', memberInput.value.trim());
      });
      const deleteButton = node('button', 'btn btn-ghost', 'Delete team');
      deleteButton.type = 'button';
      deleteButton.disabled = rosterLocked;
      deleteButton.addEventListener('click', () => void removeTeam());
      roster.append(addForm, deleteButton);
    } else if (profileCode) {
      roster.append(node('p', 'team-permission', 'Only the team leader can change this roster.'));
    }

    if (team.has_fee === false) return;
    const payment = node('section', 'team-payment');
    payment.append(node('h4', '', 'Team payment'));
    roster.append(payment);
    if (team.paid) {
      payment.append(node('p', '', 'Team fee paid.'));
      return;
    }
    if (team.payment_pending) {
      payment.append(node('p', '', 'Checkout pending. Complete or cancel it before editing the roster.'));
      const controls = node('div', 'registration-actions');
      if (checkout) {
        const amount = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(checkout.amount_due);
        const expiry = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' })
          .format(new Date(checkout.expires_at));
        payment.append(node('p', '', `${amount} · Expires ${expiry} IST`),
          node('p', '', `Payment reference ${checkout.payment_ref}`));
        try {
          const redirect = new URL(checkout.redirect_url);
          if (redirect.protocol === 'https:') {
            const resume = node('a', 'btn btn-primary', 'Resume on ERP');
            resume.href = redirect.href;
            resume.target = '_blank';
            resume.rel = 'noopener';
            controls.append(resume);
          }
        } catch { /* My Profile remains available for checkout management. */ }
      }
      const manage = node('a', 'btn btn-ghost', 'Manage checkout');
      manage.href = '/me/#open-checkouts';
      const refresh = node('button', 'btn btn-ghost', 'Refresh payment status');
      refresh.type = 'button';
      refresh.addEventListener('click', () => void openRoster(team.id));
      controls.append(manage, refresh);
      payment.append(controls);
      return;
    }

    const payButton = node('button', 'btn btn-primary', 'Pay team event fee');
    payButton.type = 'button';
    const remaining = minimumTeamSize - team.members.length - 1;
    payButton.disabled = remaining > 0;
    const feedback = node('p', 'registration-status');
    feedback.setAttribute('role', 'status');
    payButton.addEventListener('click', () => void startTeamPayment(payButton, feedback));
    if (remaining > 0) {
      payment.append(node('p', 'registration-help', `Add ${remaining} more ${remaining === 1 ? 'member' : 'members'} before paying the team fee.`));
    }
    payment.append(payButton, feedback);
  }

  async function startTeamPayment(button, feedback) {
    if (!activeTeamId || busy) return;
    busy = true;
    button.disabled = true;
    button.textContent = 'Starting payment…';
    const result = await startTeamCheckout(activeTeamId);
    busy = false;
    if (result.ok || result.code === 'TEAM_PAYMENT_PENDING') {
      renderRoster({ ...activeTeam, payment_pending: true }, result.ok ? result.data : undefined);
      return;
    }
    const error = errorMessage(result, 'Team payment');
    putStatus(feedback, error.message, error.link);
    button.disabled = false;
    button.textContent = 'Try team payment again';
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
    status.textContent = '';
  }

  async function updateMember(action, memberCode) {
    if (!activeTeam || busy) return;
    if (!memberCode || memberCode.length > 20) {
      status.textContent = 'Enter a registration code up to 20 characters long.';
      return;
    }
    busy = true;
    status.textContent = action === 'invite' ? 'Requesting invitation…' : 'Removing member…';
    const result = action === 'invite'
      ? await inviteTeamMember(activeTeamId, memberCode)
      : await removeTeamMember(activeTeamId, memberCode);
    busy = false;
    if (!result.ok) {
      const error = errorMessage(result, 'Team');
      putStatus(status, error.message, result.code === 'TEAM_PAYMENT_PENDING' ? ['/me/#open-checkouts', 'Manage checkout'] : error.link);
      return;
    }
    if (action === 'remove') renderRoster(result.data.team);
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
    onDeleted();
  }

  form.addEventListener('submit', (event) => {
    event.preventDefault();
    void openRoster(input.value);
  });
  void ensureProfileCode().then(addSavedTeamButtons);

  return {
    element: wrapper,
    open: openRoster,
    async remember(teamId) {
      await ensureProfileCode();
      saveTeamId(teamId);
      addSavedTeamButtons();
      input.value = teamId;
      await openRoster(teamId);
    },
  };
}

/** Share a category request across all events in the current view. */
export function registrationCatalog() {
  const categories = new Map();
  return (event) => {
    if (!categories.has(event.category)) {
      categories.set(event.category, getEventCategory(event.category).then((result) => {
        if (!result.ok) categories.delete(event.category);
        return result;
      }));
    }
    return categories.get(event.category);
  };
}

export function mountRegistrationControl(root, eventName, liveEvent, loadCategory) {
  root.replaceChildren();
  if (!liveEvent?.live || !liveEvent?.category) {
    root.append(node('p', 'registration-unavailable', 'Registration is currently unavailable for this event.'));
    return () => {};
  }

  const actions = node('div', 'registration-actions');
  const register = node('button', 'btn btn-primary', 'Checking registration…');
  register.type = 'button';
  const status = node('p', 'registration-status');
  status.setAttribute('role', 'status');
  const help = node('p', 'registration-help');
  const manage = node('button', 'btn btn-ghost team-toggle', 'Manage team');
  manage.type = 'button';
  manage.hidden = true;
  manage.setAttribute('aria-expanded', 'false');
  actions.append(register, manage);
  root.append(actions, help, status);
  let alive = true;
  let manager;
  let teamEvent = false;
  let minimumTeamSize = 1;
  let registrationName = liveEvent.live;
  let checked = false;

  function showManager() {
    if (!manager) manager = createTeamManager(root, eventName, minimumTeamSize, () => {
      manager.element.remove();
      manager = undefined;
      manage.hidden = true;
      manage.setAttribute('aria-expanded', 'false');
      register.textContent = 'Create team';
      register.disabled = false;
      help.textContent = 'Register as team leader to get a Team ID.';
      status.textContent = 'Team deleted.';
      register.focus({ preventScroll: true });
    });
    manage.hidden = false;
    manager.element.hidden = false;
    manage.setAttribute('aria-expanded', 'true');
    manage.textContent = 'Close roster';
    return manager;
  }

  function registered() {
    register.textContent = teamEvent ? 'Team registered' : 'Registered';
    register.disabled = true;
    help.textContent = '';
  }

  async function checkRegistration() {
    register.disabled = true;
    register.textContent = 'Checking registration…';
    status.replaceChildren();
    const result = await loadCategory(liveEvent);
    if (!alive) return;
    if (!result.ok) {
      const error = errorMessage(result, 'Event');
      putStatus(status, error.message, error.link);
      register.textContent = 'Retry registration check';
      register.disabled = false;
      return;
    }
    const events = result.data.events || [];
    const event = events.find((item) => item.name === liveEvent.live)
      || events.find((item) => item.name === liveEvent.alternate);
    if (!event) {
      register.textContent = 'Registration unavailable';
      status.textContent = 'Registration is currently unavailable for this event.';
      return;
    }
    registrationName = event.name;
    teamEvent = event.team_event;
    minimumTeamSize = event.min_team_size || 1;
    manage.hidden = !teamEvent || !event.is_registered;
    register.textContent = teamEvent ? 'Create team' : 'Register';
    help.textContent = teamEvent ? 'Register as team leader to get a Team ID.' : '';
    checked = true;
    if (event.is_registered) registered();
    else register.disabled = false;
  }

  void checkRegistration();

  manage.addEventListener('click', async () => {
    if (manager && !manager.element.hidden) {
      manager.element.hidden = true;
      manage.setAttribute('aria-expanded', 'false');
      manage.textContent = 'Manage team';
      return;
    }
    const roster = showManager();
    const me = await getMe();
    if (!alive || roster.element.hidden || !me.ok) return;
    const team = me.data.events.find((event) => event.name === registrationName)?.team;
    if (team) await roster.open(team.id);
  });

  register.addEventListener('click', async () => {
    if (!checked) {
      await checkRegistration();
      return;
    }
    register.disabled = true;
    status.textContent = teamEvent ? 'Creating team…' : 'Registering…';
    const result = await registerForEvent(registrationName);
    if (!alive) return;
    if (!result.ok) {
      const error = errorMessage(result, 'Event');
      putStatus(status, error.message, error.link);
      if (result.status === 406) {
        const me = await getMe();
        if (!alive) return;
        const team = me.ok && me.data.events.find((event) => event.name === registrationName)?.team;
        if (team) {
          teamEvent = true;
          await showManager().remember(team.id);
          status.textContent = 'Your team is already registered.';
        }
        registered();
        return;
      }
      register.disabled = false;
      return;
    }
    const teamID = result.data?.Team_ID;
    if (typeof teamID === 'string' && teamID.trim()) {
      teamEvent = true;
      status.textContent = 'Team created. Invite participants from the roster below.';
      await showManager().remember(teamID);
    } else {
      status.textContent = 'Registration complete.';
    }
    registered();
  });
  return () => { alive = false; };
}

/** Wire the registration slots rendered on /events/[slug]/. */
export function mountEventDetails() {
  const slots = [...document.querySelectorAll('[data-registration-controls]')];
  const loadCategory = registrationCatalog();
  const cleanup = slots.map((slot) => {
    const name = slot.dataset.registrationName || '';
    const category = slot.dataset.registrationCategory || '';
    const mapped = name && category ? { live: name, category, alternate: slot.dataset.registrationAlternate } : null;
    return mountRegistrationControl(slot, name, mapped, loadCategory);
  });
  return () => cleanup.forEach((remove) => remove());
}
