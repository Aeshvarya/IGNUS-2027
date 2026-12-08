import {
  checkCoupon,
  getFlagshipPasses,
  getPassTypes,
  startContingentCheckout,
  startPassCheckout,
  startPassUpgrade,
} from '../../lib/api/commerce';
import { ERP_CHECKOUT_URL } from '../../config/site';

const EVENT_FLAGS = [
  ['nrityansh', 'Nrityansh'],
  ['aayaam', 'Aayaam'],
  ['antarang', 'Antarang'],
  ['clash_of_bands', 'Clash of Bands'],
];

const normalise = (value) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().replace(/\bpass\b/g, '').replace(/\s+/g, ' ');
const isPassType = (pass) => Number.isSafeInteger(pass?.id) && pass.id > 0
  && typeof pass.name === 'string' && pass.name.trim() !== ''
  && Number.isFinite(pass.amount) && pass.amount >= 0
  && typeof pass.accommodation === 'boolean' && typeof pass.is_gold === 'boolean';
const isFlagshipPass = (pass) => Number.isSafeInteger(pass?.id) && pass.id > 0
  && typeof pass.name === 'string' && pass.name.trim() !== ''
  && Number.isFinite(pass.amount) && pass.amount >= 0;

function designForPass(pass, cards) {
  const name = normalise(pass.name);
  const exact = cards.find((card) => normalise(card.dataset.passName) === name);
  if (exact) return exact;

  const tier = pass.accommodation ? 'imperial' : name.includes('pronite') ? 'pronite' : name.includes('royal') ? 'royal' : '';
  const lane = pass.is_gold ? 'gold' : 'silver';
  if (!tier) return null;
  return cards.find((card) => card.dataset.passDesignTier === tier && card.dataset.passDesignLane === lane) || null;
}

function setText(root, selector, value) {
  const target = root.querySelector(selector);
  if (target) target.textContent = value;
}

function money(value) {
  return new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(value);
}

function renderUnmatched(pass) {
  const card = document.createElement('li');
  card.className = 'pass';
  const label = document.createElement('span');
  label.className = 'label';
  label.textContent = 'Live pass';
  const name = document.createElement('h3');
  name.textContent = pass.name;
  const price = document.createElement('span');
  price.className = 'price';
  price.textContent = money(pass.amount);
  const description = document.createElement('p');
  description.textContent = pass.description || pass.subtitle || '';
  const button = document.createElement('button');
  button.className = 'btn btn-primary';
  button.type = 'button';
  button.dataset.passChoose = '';
  button.dataset.passId = String(pass.id);
  button.dataset.passName = pass.name;
  button.textContent = 'Choose this pass';
  card.append(label, name, price);
  if (description.textContent) card.append(description);
  card.append(button);
  return card;
}

function validRedirect(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.href : null;
  } catch {
    return null;
  }
}

function formatExpiry(value) {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-IN', {
    dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
  }).format(date) + ' IST';
}

/** The live pass catalogue and payment dialog. No local pass ID can start a transaction. */
export function mountPasses() {
  const page = document.querySelector('[data-page="passes"]');
  const dialog = document.querySelector('[data-pass-checkout]');
  if (!page || !dialog) return () => {};

  const state = page.querySelector('[data-pass-state]');
  const retry = page.querySelector('[data-pass-retry]');
  const note = page.querySelector('[data-pass-note]');
  const cards = [...page.querySelectorAll('[data-pass-card]')];
  const extraSection = page.querySelector('[data-pass-extra]');
  const extraList = page.querySelector('[data-pass-extra-list]');
  const flagshipSection = page.querySelector('[data-flagship-section]');
  const flagshipList = page.querySelector('[data-flagship-passes]');
  const flagshipState = page.querySelector('[data-flagship-state]');
  const flagshipRetry = page.querySelector('[data-flagship-retry]');
  const checkoutState = dialog.querySelector('[data-checkout-state]');
  const checkoutStart = dialog.querySelector('[data-checkout-start]');
  const checkoutSummary = dialog.querySelector('[data-checkout-summary]');
  const checkoutRedirect = dialog.querySelector('[data-checkout-redirect]');
  const checkoutPending = dialog.querySelector('[data-checkout-pending]');
  const loginLink = dialog.querySelector('[data-checkout-login]');
  const modeField = dialog.querySelector('[data-contingent-members]');
  const membersInput = dialog.querySelector('[data-contingent-input]');
  const couponBox = dialog.querySelector('[data-checkout-coupon]');
  const couponState = dialog.querySelector('[data-coupon-state]');
  const couponInput = dialog.querySelector('[data-coupon-input]');
  const listeners = [];
  let selectedPass = null;

  const on = (target, event, listener) => {
    target?.addEventListener(event, listener);
    if (target) listeners.push(() => target.removeEventListener(event, listener));
  };

  function setCatalogueError(target, message, status, retryButton) {
    target.textContent = status === 401 || status === 403
      ? 'This catalogue is not available to the current account.'
      : message || 'The catalogue is unavailable right now.';
    target.setAttribute('role', 'alert');
    if (retryButton) retryButton.hidden = false;
  }

  function renderPasses(passTypes) {
    cards.forEach((card) => { card.hidden = true; card.dataset.passId = ''; });
    page.querySelectorAll('[data-pass-tier]').forEach((tier) => { tier.hidden = true; });
    if (extraList) extraList.replaceChildren();
    const unmatched = [];
    for (const pass of passTypes) {
      const card = designForPass(pass, cards);
      if (!card) { unmatched.push(pass); continue; }
      card.hidden = false;
      card.closest('[data-pass-tier]')?.removeAttribute('hidden');
      card.dataset.passId = String(pass.id);
      setText(card, '[data-pass-live-name]', pass.name);
      setText(card, '[data-pass-price]', `${money(pass.amount)} + GST`);
      const description = card.querySelector('[data-pass-description]');
      if (description) {
        const text = pass.description || pass.subtitle || '';
        description.replaceChildren();
        if (text) {
          const p = document.createElement('p');
          p.className = 'label';
          p.textContent = text;
          description.append(p);
        }
      }
      const button = card.querySelector('[data-pass-choose]');
      if (button) {
        button.disabled = false;
        button.textContent = 'Choose this pass';
        button.dataset.passId = String(pass.id);
        button.dataset.passName = pass.name;
      }
    }
    if (unmatched.length && extraList && extraSection) {
      extraList.replaceChildren(...unmatched.map(renderUnmatched));
      extraSection.hidden = false;
    } else if (extraSection) {
      extraSection.hidden = true;
    }
    const hasPasses = passTypes.length > 0;
    state.hidden = hasPasses;
    state.textContent = hasPasses ? '' : 'No published passes are available right now.';
    retry.hidden = true;
    note.hidden = !hasPasses;
    if (!hasPasses) state.setAttribute('role', 'status');
  }

  function showPassPreview(message, priceLabel = 'Live price unavailable', actionLabel = 'Live availability unavailable') {
    cards.forEach((card) => {
      card.hidden = false;
      card.dataset.passId = '';
      card.closest('[data-pass-tier]')?.removeAttribute('hidden');
      setText(card, '[data-pass-price]', priceLabel);
      const button = card.querySelector('[data-pass-choose]');
      if (button) {
        button.disabled = true;
        button.dataset.passId = '';
        button.textContent = actionLabel;
      }
    });
    if (extraSection) extraSection.hidden = true;
    note.hidden = true;
    state.textContent = message;
    state.hidden = false;
    state.setAttribute('role', 'status');
  }

  async function loadPasses() {
    showPassPreview('Loading live prices and availability…', 'Checking live price…', 'Checking availability…');
    retry.hidden = true;
    const result = await getPassTypes();
    if (!result.ok) {
      setCatalogueError(state, result.message, result.status, retry);
      // Keep the designed pass descriptions visible while the live catalogue is unavailable.
      // Prices and IDs remain absent, and all checkout actions stay disabled.
      const message = state.textContent;
      showPassPreview(message);
      state.setAttribute('role', 'alert');
      retry.hidden = false;
      return;
    }
    if (!Array.isArray(result.data)) {
      setCatalogueError(state, 'The pass catalogue returned an invalid response.', 0, retry);
      return;
    }
    const valid = result.data.filter(isPassType);
    renderPasses(valid);
    if (valid.length < result.data.length) {
      state.hidden = false;
      state.textContent = 'Some catalogue entries were incomplete and are not available for checkout.';
      state.setAttribute('role', 'alert');
      retry.hidden = false;
    }
  }

  function renderFlagshipPasses(items) {
    flagshipList.replaceChildren(...items.map((pass) => {
      const card = document.createElement('li');
      card.className = 'pass';
      const name = document.createElement('h3');
      name.textContent = pass.name;
      const price = document.createElement('span');
      price.className = 'price';
      price.textContent = `${money(pass.amount)} + GST`;
      const included = EVENT_FLAGS.filter(([key]) => pass[key]).map(([, label]) => label);
      const details = document.createElement('p');
      details.textContent = included.length ? `Includes: ${included.join(', ')}` : 'No flagship events are listed for this pass.';
      const availability = document.createElement('span');
      availability.className = 'label';
      availability.textContent = 'Checkout is not available for this catalogue yet.';
      card.append(name, price, details, availability);
      return card;
    }));
    flagshipState.textContent = items.length ? '' : 'No flagship pass listings are available right now.';
    flagshipSection.hidden = false;
  }

  async function loadFlagshipPasses() {
    flagshipState.textContent = 'Loading flagship pass listings…';
    flagshipRetry.hidden = true;
    const result = await getFlagshipPasses();
    if (!result.ok) {
      setCatalogueError(flagshipState, result.message, result.status, flagshipRetry);
      flagshipSection.hidden = false;
      return;
    }
    if (!Array.isArray(result.data)) {
      setCatalogueError(flagshipState, 'The flagship catalogue returned an invalid response.', 0, flagshipRetry);
      flagshipSection.hidden = false;
      return;
    }
    renderFlagshipPasses(result.data.filter(isFlagshipPass));
  }

  function resetDialog() {
    checkoutState.textContent = '';
    checkoutSummary.hidden = true;
    checkoutRedirect.hidden = true;
    checkoutPending.hidden = true;
    loginLink.hidden = true;
    couponState.textContent = '';
    couponInput.value = '';
    couponBox.hidden = true;
    membersInput.value = '';
    modeField.hidden = true;
    dialog.querySelector('input[name="checkout-mode"][value="pass"]').checked = true;
    checkoutStart.disabled = false;
    checkoutStart.textContent = 'Continue';
  }

  async function startCheckout() {
    if (!selectedPass || checkoutStart.disabled) return;
    const mode = dialog.querySelector('input[name="checkout-mode"]:checked')?.value || 'pass';
    checkoutStart.disabled = true;
    checkoutStart.textContent = 'Starting checkout…';
    let result;
    try {
      if (mode === 'contingent') {
        const members = membersInput.value.split(/[\n,;]/).map((code) => code.trim()).filter(Boolean);
        const unique = new Set(members);
        if (members.length < 2 || members.length > 500 || unique.size !== members.length || members.some((code) => code.length > 20)) {
          checkoutState.textContent = 'Enter 2–500 distinct registration codes, each no longer than 20 characters.';
          checkoutStart.disabled = false;
          checkoutStart.textContent = 'Try again';
          return;
        }
        result = await startContingentCheckout(selectedPass.id, members);
      } else if (mode === 'upgrade') {
        result = await startPassUpgrade(selectedPass.id);
      } else {
        result = await startPassCheckout(selectedPass.id);
      }
    } catch {
      checkoutState.textContent = 'Could not start checkout. Check your connection and try again.';
      checkoutStart.disabled = false;
      checkoutStart.textContent = 'Try again';
      return;
    }

    if (!result.ok) {
      checkoutState.textContent = result.status === 401
        ? 'Sign in with a completed profile to continue.'
        : result.status === 403
          ? 'This account is not allowed to start this checkout.'
          : result.message;
      loginLink.hidden = result.status !== 401;
      checkoutStart.disabled = false;
      checkoutStart.textContent = 'Try again';
      return;
    }

    const checkout = result.data;
    // The backend may return an empty redirect_url (staging does): fall back to the configured ERP page.
    const href = validRedirect(checkout?.redirect_url) || validRedirect(ERP_CHECKOUT_URL);
    if (!checkout || typeof checkout.payment_ref !== 'string' || typeof checkout.payment_for !== 'string'
      || typeof checkout.entity_id !== 'string' || !Number.isFinite(checkout.amount_due) || !href
      || typeof checkout.expires_at !== 'string') {
      checkoutState.textContent = 'The payment service returned incomplete checkout details. No payment status was assumed.';
      checkoutStart.disabled = false;
      checkoutStart.textContent = 'Try again';
      return;
    }
    setText(dialog, '[data-checkout-type]', checkout.payment_for);
    setText(dialog, '[data-checkout-entity]', checkout.entity_id);
    setText(dialog, '[data-checkout-amount]', money(checkout.amount_due));
    setText(dialog, '[data-checkout-expiry]', formatExpiry(checkout.expires_at));
    setText(dialog, '[data-checkout-reference]', checkout.payment_ref);
    checkoutRedirect.href = href;
    checkoutSummary.hidden = false;
    checkoutRedirect.hidden = false;
    checkoutPending.hidden = false;
    checkoutState.textContent = 'Checkout created. Payment status stays pending until the backend confirms settlement.';
    checkoutStart.textContent = 'Checkout pending';
    // The summary pushes the payment link below the dialog's fold on most screens: bring it into view.
    checkoutPending.scrollIntoView({ block: 'nearest' });
  }

  on(retry, 'click', loadPasses);
  on(flagshipRetry, 'click', loadFlagshipPasses);
  on(page, 'click', (event) => {
    const button = event.target instanceof Element ? event.target.closest('[data-pass-choose]') : null;
    if (!button || button.disabled) return;
    const id = Number(button.dataset.passId);
    if (!Number.isSafeInteger(id) || id <= 0) return;
    selectedPass = { id, name: button.dataset.passName || '' };
    resetDialog();
    setText(dialog, '[data-checkout-pass-name]', selectedPass.name);
    dialog.showModal();
  });
  on(dialog, 'change', (event) => {
    if (event.target instanceof HTMLInputElement && event.target.name === 'checkout-mode') {
      modeField.hidden = event.target.value !== 'contingent';
    }
  });
  on(dialog.querySelector('[data-checkout-start]'), 'click', startCheckout);
  on(dialog.querySelector('[data-checkout-close]'), 'click', () => dialog.close());
  on(dialog, 'click', (event) => { if (event.target === dialog) dialog.close(); });
  on(dialog.querySelector('[data-checkout-coupon-toggle]'), 'click', () => { couponBox.hidden = !couponBox.hidden; });
  on(dialog.querySelector('[data-coupon-check]'), 'click', async () => {
    const code = couponInput.value.trim();
    if (!code) { couponState.textContent = 'Enter a coupon code first.'; return; }
    couponState.textContent = 'Checking code…';
    const result = await checkCoupon(code);
    couponState.textContent = result.ok
      ? 'This code is valid. The coupon API does not return a discount amount, so checkout price is unchanged.'
      : result.status === 401 || result.status === 403
        ? 'Coupon checking is not available to this account.'
        : result.message;
  });

  void loadPasses();
  void loadFlagshipPasses();
  return () => { listeners.forEach((remove) => remove()); if (dialog.open) dialog.close(); };
}
