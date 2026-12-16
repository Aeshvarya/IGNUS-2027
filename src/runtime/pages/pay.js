import { lookupPayeeCheckout } from '../../lib/api/commerce';
import { SITE } from '../../config/site';

const money = new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' });
const expiry = new Intl.DateTimeFormat('en-IN', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: SITE.timezone,
});

export function mountPayeeCheckout() {
  const root = document.querySelector('[data-payee-checkout]');
  if (!root) return () => {};
  const select = (name) => root.querySelector(`[data-payee-${name}]`);
  const form = select('form');
  const submit = select('submit');
  const refresh = select('refresh');
  const result = select('result');
  const inputs = form.querySelectorAll('input');
  const feedback = select('feedback');
  const portal = select('portal');
  const instructions = select('instructions');
  let alive = true;
  let loading = false;

  async function lookup(event) {
    event.preventDefault();
    if (loading) return;
    loading = submit.disabled = refresh.disabled = true;
    result.hidden = true;
    feedback.textContent = 'Checking payment…';
    const values = new FormData(form);
    inputs.forEach((input) => { input.readOnly = true; });
    const response = await lookupPayeeCheckout(
      String(values.get('reference')).trim(),
      String(values.get('email')).trim(),
    );
    if (!alive) return;
    loading = submit.disabled = refresh.disabled = false;
    inputs.forEach((input) => { input.readOnly = false; });
    if (!response.ok) {
      feedback.textContent = response.message;
      return;
    }
    const payment = response.data;
    feedback.textContent = `Payment status: ${payment.status}.`;
    select('company').textContent = payment.company_name;
    select('description').textContent = payment.description;
    const rows = [
      ['Payee ID', payment.payee_id],
      ['Payment reference', payment.payment_ref],
      ['Status', payment.status],
      ['Before GST', money.format(payment.taxable_amount)],
      ['CGST', money.format(payment.cgst_amount)],
      ['SGST', money.format(payment.sgst_amount)],
      ['Total', money.format(payment.amount_due)],
    ];
    if (payment.status === 'Pending' || payment.status === 'Expired') {
      rows.push(['Expiry', `${expiry.format(new Date(payment.expires_at))} IST`]);
    }
    select('details').replaceChildren(...rows.map(([label, value]) => {
      const row = document.createElement('div');
      const dt = document.createElement('dt');
      const dd = document.createElement('dd');
      dt.textContent = label;
      dd.textContent = value;
      row.append(dt, dd);
      return row;
    }));
    portal.hidden = instructions.hidden = true;
    portal.removeAttribute('href');
    if (payment.status === 'Pending' && payment.redirect_url) {
      try {
        const url = new URL(payment.redirect_url);
        if (url.protocol === 'https:' && !url.username && !url.password) {
          portal.href = url.href;
          portal.hidden = instructions.hidden = false;
          const type = payment.payment_for === 'SPONSOR' ? 'Sponsorship' : 'Stall / Vendor';
          instructions.textContent = `On ERP, select ${type} and enter ${payment.payee_id}. Return here to refresh the payment status.`;
        }
      } catch { /* Only configured HTTPS portals can be opened. */ }
    }
    if (payment.status === 'Pending' && portal.hidden) {
      instructions.hidden = false;
      instructions.textContent = 'The ERP payment link is currently unavailable. Contact IGNUS for help.';
    }
    result.hidden = false;
  }
  function clearResult() {
    result.hidden = true;
    feedback.textContent = '';
  }
  form.addEventListener('submit', lookup);
  form.addEventListener('input', clearResult);
  return () => {
    alive = false;
    form.removeEventListener('submit', lookup);
    form.removeEventListener('input', clearResult);
  };
}
