import { AVATARS } from '../config/site';

/**
 * Avatar art: shows the picked class's illustration (public/avatars/<key>.webp) in a frame,
 * with a "summon" when it changes: the old art glitches out, a ring and a diamond flash burst
 * in the class colour, and the new art rises in. Used by the home page's character select and
 * by the player pass on sign-up and sign-in.
 *
 * Markup: a root with [data-art] holding two <img data-art-img> (they take turns), and optionally
 * [data-art-name] / [data-art-line] text slots. The root gets --c (class colour), data-avatar,
 * and the classes has-avatar (art showing) and is-summoning (burst playing).
 */
export const avatarSrc = (key) => `/avatars/${key}.webp`;

export function mountAvatarArt(root) {
  const none = { show() {}, destroy() {} };
  if (!root) return none;
  const imgs = [...root.querySelectorAll('[data-art-img]')];
  if (imgs.length < 2) return none;
  const name = root.querySelector('[data-art-name]');
  const line = root.querySelector('[data-art-line]');
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let current = null;
  let front = 0;
  let token = 0;
  let timer = 0;

  function show(key, { animate = true } = {}) {
    const a = AVATARS[key];
    if (!a || key === current) return;
    const mine = ++token;
    const incoming = imgs[front ^ 1];
    const outgoing = imgs[front];
    root.style.setProperty('--c', a.color);
    root.dataset.avatar = key;
    if (name) name.textContent = a.name;
    if (line) line.textContent = a.line;
    incoming.src = avatarSrc(key);
    incoming.alt = `${a.name} avatar`;
    outgoing.alt = '';

    const swap = () => {
      if (mine !== token) return; // a newer pick won the race
      const play = animate && !reduce;
      outgoing.classList.remove('is-in');
      outgoing.classList.toggle('is-out', play && !!current);
      incoming.classList.remove('is-out');
      incoming.classList.remove('is-in');
      root.classList.add('has-avatar');
      if (play) {
        root.classList.remove('is-summoning');
        void root.offsetWidth; // restart the burst
        root.classList.add('is-summoning');
        clearTimeout(timer);
        timer = setTimeout(() => root.classList.remove('is-summoning'), 1200);
      }
      void incoming.offsetWidth;
      incoming.classList.add('is-in');
      incoming.classList.toggle('no-anim', !play);
      front ^= 1;
      current = key;
    };
    if (incoming.decode) incoming.decode().then(swap, swap);
    else swap();
  }

  return { show, destroy() { clearTimeout(timer); token++; } };
}
