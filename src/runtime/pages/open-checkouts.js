import { cancelContingentCheckout, getOpenContingentCheckouts } from '../../lib/api/commerce';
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
      row.append(
        element('strong', `Contingent ID ${checkout.entity_id}`),
        element('p', `${checkout.member_count} passes · ${money.format(checkout.amount_due)} · Expires ${expiry.format(new Date(checkout.expires_at))} IST`),
        element('p', `Payment reference ${checkout.payment_ref}`),
      );
      const controls = element('div', '', 'me-invitation-actions');
      const resume = createResumeLink(checkout.redirect_url);
      if (resume) controls.append(resume);
      else row.append(element('p', 'The ERP link is unavailable.'));
      const cancel = element('button', 'Cancel checkout', 'btn btn-ghost');
      cancel.type = 'button';
      cancel.dataset.cancelCheckout = checkout.payment_ref;
      controls.append(cancel);
      row.append(controls);
      return row;
    }));
  }

  async function load() {
    const result = await getOpenContingentCheckouts();
    if (!active) return;
    if (!result.ok) {
      message.textContent = 'Could not load open checkouts. Reload the page to try again.';
      return;
    }
    render(result.data);
    if (!result.data.length && !message.textContent) message.textContent = 'You have no open contingent checkouts.';
  }

  async function onClick(event) {
    const button = event.target.closest('[data-cancel-checkout]');
    if (!button || cancelling || !window.confirm('Cancel this checkout? If you already paid on ERP, check the payment status first.')) return;
    cancelling = true;
    button.disabled = true;
    const result = await cancelContingentCheckout(button.dataset.cancelCheckout);
    if (!active) return;
    message.textContent = result.ok ? 'Checkout cancelled. You can start a new checkout on the Passes page.' : result.message;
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
