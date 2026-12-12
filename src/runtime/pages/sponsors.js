const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Sponsors page: stats count up when they come into view; Copy buttons copy a phone number or email. */
export function mountSponsors() {
  const cleanups = [];

  const counters = [...document.querySelectorAll('.sp-stats [data-count]')];
  if (counters.length && !reduced() && 'IntersectionObserver' in window) {
    const fmt = new Intl.NumberFormat('en-IN');
    const run = (el) => {
      const target = Number(el.dataset.count) || 0;
      const t0 = performance.now(), dur = 1400;
      const step = (now) => {
        const k = Math.min(1, (now - t0) / dur);
        el.textContent = fmt.format(Math.round(target * (1 - Math.pow(1 - k, 3))));
        if (k < 1) el._raf = requestAnimationFrame(step);
      };
      el.textContent = '0';
      el._raf = requestAnimationFrame(step);
    };
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) if (en.isIntersecting) { io.unobserve(en.target); run(en.target); }
    }, { threshold: 0.6 });
    counters.forEach((el) => io.observe(el));
    cleanups.push(() => { io.disconnect(); counters.forEach((el) => { cancelAnimationFrame(el._raf); el.textContent = new Intl.NumberFormat('en-IN').format(Number(el.dataset.count)); }); });
  }

  const onCopy = async (e) => {
    const b = e.target instanceof Element ? e.target.closest('[data-copy]') : null;
    if (!b) return;
    try {
      await navigator.clipboard.writeText(b.dataset.copy);
      b.textContent = 'Copied';
      b.classList.add('is-done');
    } catch {
      b.textContent = 'Press ⌘C';
    }
    clearTimeout(b._t);
    b._t = setTimeout(() => { b.textContent = 'Copy'; b.classList.remove('is-done'); }, 1800);
  };
  document.addEventListener('click', onCopy);
  cleanups.push(() => document.removeEventListener('click', onCopy));

  return () => cleanups.forEach((f) => f());
}

/**
 * Payment page: a click on "Pay on ERP" opens a short hand-off (3 s countdown, Cancel, Go now)
 * and then leaves for the portal. ?for=<id> highlights and scrolls to one card.
 */
export function mountSponsorPay() {
  const root = document.querySelector('[data-pay]');
  const dlg = root?.querySelector('[data-pay-handoff]');
  if (!root || !dlg) return () => {};
  const count = dlg.querySelector('[data-pay-count]');
  const where = dlg.querySelector('[data-pay-where]');
  const now = dlg.querySelector('[data-pay-now]');
  const portal = dlg.querySelector('.pay-portal');
  let timer = 0, raf = 0;

  const pick = new URLSearchParams(location.search).get('for');
  const picked = pick && root.querySelector(`[data-pay-card="${CSS.escape(pick)}"]`);
  if (picked) { picked.classList.add('is-picked'); picked.scrollIntoView({ block: 'center', behavior: reduced() ? 'auto' : 'smooth' }); }

  const stop = () => { clearInterval(timer); cancelAnimationFrame(raf); };
  const leave = (url) => { stop(); location.assign(url); };

  const onClick = (e) => {
    const a = e.target instanceof Element ? e.target.closest('[data-pay-go]') : null;
    if (!a || e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
    const url = a.href;
    if (!/^https:\/\//i.test(url)) return;
    e.preventDefault();
    const host = new URL(url).host;
    where.textContent = `${a.dataset.payGo}: you are leaving IGNUS for ${host}.`;
    now.href = url;
    let left = 3;
    count.textContent = String(left);
    dlg.showModal();
    const t0 = performance.now();
    const ring = (t) => { portal.style.setProperty('--p', String(Math.min(1, (t - t0) / 3000))); raf = requestAnimationFrame(ring); };
    if (!reduced()) raf = requestAnimationFrame(ring); else portal.style.setProperty('--p', '1');
    timer = setInterval(() => {
      left -= 1;
      count.textContent = String(Math.max(0, left));
      if (left <= 0) leave(url);
    }, 1000);
  };
  const onCancel = () => { stop(); dlg.close(); };
  const onClose = () => stop();

  root.addEventListener('click', onClick);
  dlg.querySelector('[data-pay-cancel]').addEventListener('click', onCancel);
  dlg.addEventListener('close', onClose);
  return () => {
    stop();
    root.removeEventListener('click', onClick);
    dlg.removeEventListener('close', onClose);
    if (dlg.open) dlg.close();
  };
}
