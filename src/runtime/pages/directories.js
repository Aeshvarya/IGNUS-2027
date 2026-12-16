import brochureTeam from '../../content/team.json';
import { getCoreTeam, getSponsors } from '../../lib/api/commerce';

const COLORS = ['var(--rani)', 'var(--acid)', 'var(--portal)', 'var(--saffron)', 'var(--jodhpur)'];
const SOCIALS = [
  ['insta_link', 'Instagram'],
  ['linkedin_link', 'LinkedIn'],
  ['twitter_link', 'Twitter'],
  ['github_link', 'GitHub'],
];

function initials(value) {
  return value.trim().split(/\s+/).map((part) => part[0]).join('').slice(0, 2).toUpperCase() || '?';
}

function publicUrl(value) {
  if (typeof value !== 'string' || !value.trim()) return null;
  try {
    const url = new URL(value.trim(), window.location.origin);
    if (url.protocol === 'https:' || (url.origin === window.location.origin && url.protocol === window.location.protocol)) return url.href;
  } catch { /* Ignore malformed directory links and show the non-link fallback. */ }
  return null;
}

function addInitials(parent, name, className) {
  const fallback = document.createElement('span');
  fallback.className = className;
  fallback.textContent = initials(name);
  parent.append(fallback);
  return fallback;
}

function makeImage(parent, src, name, fallbackClass) {
  const href = publicUrl(src);
  if (!href) {
    addInitials(parent, name, fallbackClass);
    return;
  }
  const image = document.createElement('img');
  image.src = href;
  image.alt = '';
  image.loading = 'lazy';
  image.addEventListener('error', () => {
    image.replaceWith(Object.assign(document.createElement('span'), {
      className: fallbackClass,
      textContent: initials(name),
    }));
  }, { once: true });
  parent.append(image);
}

function grouped(items, key) {
  const groups = new Map();
  for (const item of items) {
    const label = typeof item[key] === 'string' && item[key].trim() ? item[key].trim() : 'Other';
    if (!groups.has(label)) groups.set(label, []);
    groups.get(label).push(item);
  }
  return groups;
}

function showEmpty(state, kind) {
  state.hidden = false;
  state.setAttribute('role', 'status');
  state.textContent = kind === 'sponsors' ? 'No sponsors are listed yet.' : 'No core team members are listed yet.';
}

/** Live public directories. Entries are built with text nodes because all values come from the API. */
export function mountDirectory() {
  const root = document.querySelector('[data-live-directory]');
  if (!root) return () => {};
  const kind = root.dataset.liveDirectory;
  const listedTeam = brochureTeam.map((member) => ({ ...member, department: member.vertical }));
  const state = root.querySelector('[data-directory-state]');
  const retry = root.querySelector('[data-directory-retry]');
  const content = root.querySelector('[data-directory-content]');
  const listeners = [];
  const on = (target, event, listener) => {
    target?.addEventListener(event, listener);
    if (target) listeners.push(() => target.removeEventListener(event, listener));
  };

  function renderSponsors(items) {
    content.replaceChildren();
    for (const [designation, sponsors] of grouped(items, 'designation')) {
      const section = document.createElement('section');
      section.className = 'tier';
      const heading = document.createElement('h2');
      heading.className = 'section-title';
      heading.textContent = designation;
      const list = document.createElement('ul');
      list.className = 'logo-wall';
      list.style.setProperty('--min', '11rem');
      list.style.setProperty('--h', '6rem');
      for (const sponsor of sponsors) {
        const item = document.createElement('li');
        const tile = document.createElement(publicUrl(sponsor.link) ? 'a' : 'div');
        tile.className = 'logo-tile';
        const href = publicUrl(sponsor.link);
        if (href) {
          tile.href = href;
          tile.target = '_blank';
          tile.rel = 'noopener sponsored';
        }
        makeImage(tile, sponsor.image, sponsor.name, 'logo-fallback');
        if (sponsor.image) {
          const image = tile.querySelector('img');
          if (image) image.alt = sponsor.name;
        }
        const name = document.createElement('small');
        name.textContent = sponsor.name;
        tile.append(name);
        item.append(tile);
        list.append(item);
      }
      section.append(heading, list);
      content.append(section);
    }
  }

  function renderTeam(items) {
    content.replaceChildren();
    let departmentIndex = 0;
    for (const [department, members] of grouped(items, 'department')) {
      const section = document.createElement('section');
      section.setAttribute('aria-labelledby', `core-team-${departmentIndex}`);
      const heading = document.createElement('h2');
      heading.className = 'section-title';
      heading.id = `core-team-${departmentIndex++}`;
      heading.textContent = department;
      const list = document.createElement('ul');
      list.className = 'team-grid';
      for (const [index, member] of members.entries()) {
        const item = document.createElement('li');
        item.className = 'member';
        const face = document.createElement('span');
        face.className = 'face';
        face.style.setProperty('--c', COLORS[(departmentIndex + index) % COLORS.length]);
        face.setAttribute('aria-hidden', 'true');
        makeImage(face, member.avatar, member.name, 'face-fallback');
        const name = document.createElement('h3');
        name.textContent = member.name;
        item.append(face, name);
        if (member.role) {
          const role = document.createElement('p');
          role.textContent = member.role;
          item.append(role);
        }
        const socials = document.createElement('nav');
        socials.className = 'directory-socials';
        socials.setAttribute('aria-label', `${member.name} social links`);
        for (const [field, label] of SOCIALS) {
          const href = publicUrl(member[field]);
          if (!href) continue;
          const link = document.createElement('a');
          link.href = href;
          link.target = '_blank';
          link.rel = 'noopener';
          link.textContent = label;
          socials.append(link);
        }
        if (socials.childElementCount) item.append(socials);
        list.append(item);
      }
      section.append(heading, list);
      content.append(section);
    }
  }

  async function load() {
    state.textContent = kind === 'sponsors' ? 'Loading sponsor directory…' : 'Loading core team…';
    state.hidden = false;
    state.setAttribute('role', 'status');
    retry.hidden = true;
    content.replaceChildren();
    const result = kind === 'sponsors' ? await getSponsors() : await getCoreTeam();
    if (!result.ok) {
      if (kind === 'team') renderTeam(listedTeam);
      state.textContent = result.status === 401 || result.status === 403
        ? 'This directory is not available to the current account.'
        : result.message || 'This directory is unavailable right now.';
      state.setAttribute('role', 'alert');
      if (result.status === 401) {
        const link = document.createElement('a');
        link.href = '/login/';
        link.textContent = ' Sign in';
        state.append(link);
      }
      retry.hidden = false;
      return;
    }
    if (!Array.isArray(result.data)) {
      state.textContent = 'The directory returned an invalid response.';
      state.setAttribute('role', 'alert');
      retry.hidden = false;
      return;
    }
    const valid = kind === 'sponsors'
      ? result.data.filter((entry) => typeof entry?.name === 'string' && entry.name.trim())
      : result.data.filter((entry) => typeof entry?.name === 'string' && entry.name.trim());
    if (!valid.length) {
      if (kind === 'team') {
        renderTeam(listedTeam);
        state.hidden = true;
      } else showEmpty(state, kind);
      return;
    }
    if (kind === 'sponsors') renderSponsors(valid);
    else renderTeam(valid);
    state.hidden = true;
  }

  on(retry, 'click', load);
  void load();
  return () => listeners.forEach((remove) => remove());
}
