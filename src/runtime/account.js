import { navigate } from 'astro:transitions/client';
import { hasBackend, hasSessionHint, loadUser, onUserChange, cachedUser, signOut, errorMessage } from '../lib/api';

/**
 * Signed-in state in the header, kept in step across router swaps (the header re-renders per page).
 * - "Register" → "My profile" (/me/) when signed in.
 * - Menu "Log in" → "Log out" when signed in; logging out clears the session and goes home.
 * The LoggedIn hint cookie paints the state instantly; user-details then confirms it.
 */

function paint(signedIn) {
  const cta = document.querySelector('[data-register]');
  if (cta) {
    if (!cta.dataset.signedOutHref) cta.dataset.signedOutHref = cta.getAttribute('href') || '/signup/';
    cta.textContent = signedIn ? 'My profile' : 'Register';
    cta.setAttribute('href', signedIn ? '/me/' : cta.dataset.signedOutHref);
  }
  const item = document.querySelector('[data-menu-login]');
  if (item) {
    item.querySelector('b').textContent = signedIn ? 'Log out' : 'Log in';
    item.querySelector('small').textContent = signedIn ? 'End this session' : 'Player account';
    item.toggleAttribute('data-logout', signedIn);
  }
}

const isSignedIn = () => {
  const u = cachedUser();
  return u === undefined ? hasSessionHint() : !!u;
};

export function initAccountUI() {
  if (!hasBackend) return;
  paint(isSignedIn());
  onUserChange((u) => paint(!!u));
  document.addEventListener('astro:after-swap', () => paint(isSignedIn()));
  // confirm the hint in the background; a dead session flips the header back
  loadUser().catch(() => { /* server unreachable: keep the hint */ });

  document.addEventListener('click', async (e) => {
    const t = e.target instanceof Element ? e.target.closest('[data-logout]') : null;
    if (!t) return;
    e.preventDefault();
    document.getElementById('pause')?.close();
    try {
      await signOut();
    } catch (err) {
      alert(errorMessage(err, 'logout'));
      return;
    }
    navigate('/');
  }, true); // capture: runs before the router turns the menu link into a page navigation
}
