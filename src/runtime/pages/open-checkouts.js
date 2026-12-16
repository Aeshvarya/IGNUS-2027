import { cancelContingentCheckout, cancelTeamCheckout, getOpenContingentCheckouts, getOpenTeamCheckouts } from '../../lib/api/commerce';
import { SITE } from '../../config/site.js';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const expiry = new Intl.DateTimeFormat('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: SITE.timezone });

function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text) node.textContent = text;
  if (className) node.className = className;
  return node;
}

function createResumeLink(url) {
  const link = element('a', 'Resume on ERP', 'btn btn-primary');
  try {
    const target = new URL(url);
    if (target.protocol !== 'https:') return null;
    link.href = target.href;
  } catch {
    return null;
  }
  link.target = '_blank';
  link.rel = 'noopener';
  return link;
}

export function mountOpenCheckouts(section) {
  const list = section.querySelector('[data-open-checkouts]');
  const message = section.querySelector('[data-checkout-message]');
  let active = true;
  let cancelling = false;

  function render(checkouts) {
    list.replaceChildren(...checkouts.map((checkout) => {
      const row = element('li', '', 'panel-ink');
      const team = checkout.payment_for === 'TEAM';
      const summary = team ? `Team ID ${checkout.entity_id}` : `${checkout.member_count} passes`;
      row.append(
        element('strong', team ? checkout.event_name : `Contingent ID ${checkout.entity_id}`),
        element('p', `${summary} · ${money.format(checkout.amount_due)} · Expires ${expiry.format(new Date(checkout.expires_at))} IST`),
        element('p', `Payment reference ${checkout.payment_ref}`),
      );
      const controls = element('div', '', 'me-invitation-actions');
      const resume = createResumeLink(checkout.redirect_url);
      if (resume) controls.append(resume);
      else row.append(element('p', team && !checkout.can_resume ? 'The team member who started this checkout can resume it.' : 'The ERP link is unavailable.'));
      const cancel = element('button', 'Cancel checkout', 'btn btn-ghost');
      cancel.type = 'button';
      cancel.dataset.cancelCheckout = checkout.payment_ref;
      cancel.dataset.paymentFor = checkout.payment_for;
      controls.append(cancel);
      row.append(controls);
      return row;
    }));
  }

  async function load() {
    const results = await Promise.all([getOpenTeamCheckouts(), getOpenContingentCheckouts()]);
    if (!active) return;
    const checkouts = results.flatMap((result) => result.ok ? result.data : []);
    render(checkouts);
    if (results.some((result) => !result.ok)) {
      message.textContent = 'Some open checkouts could not load. Reload the page to try again.';
    } else if (!checkouts.length && !message.textContent) {
      message.textContent = 'You have no open checkouts.';
    }
  }

  async function onClick(event) {
    const button = event.target.closest('[data-cancel-checkout]');
    if (!button || cancelling || !window.confirm('Cancel this checkout? If you already paid on ERP, check the payment status first.')) return;
    cancelling = true;
    button.disabled = true;
    const team = button.dataset.paymentFor === 'TEAM';
    const cancel = team ? cancelTeamCheckout : cancelContingentCheckout;
    const result = await cancel(button.dataset.cancelCheckout);
    if (!active) return;
    message.textContent = result.ok
      ? team ? 'Team checkout cancelled. You can edit the roster again.' : 'Checkout cancelled. You can start a new checkout on the Passes page.'
      : result.message;
    if (result.ok) button.closest('li').remove();
    if (result.ok || result.status === 404 || result.status === 409) await load();
    button.disabled = false;
    cancelling = false;
  }

  section.hidden = false;
  section.addEventListener('click', onClick);
  void load().then(() => {
    if (active && location.hash === '#open-checkouts') section.scrollIntoView({ block: 'start' });
  });
  return () => {
    active = false;
    section.removeEventListener('click', onClick);
  };
}
