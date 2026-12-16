import { mountEventBoard } from './events.js';
import { mountSchedule } from './schedule.js';
import { mountAuth } from './auth.js';
import { mountQuest } from './quest.js';
import { mountMe } from './me.js';
import { mountPasses } from './passes.js';
import { mountPayeeCheckout } from './pay.js';
import { mountDirectory } from './directories.js';
import { mountEventDetails } from './registration.js';

/**
 * Controller for content pages. They live inside the Shift: the world holds a pose per page
 * (the camera flies there on navigation) and renders in ambient mode (half rate, frozen when idle)
 * to keep reading smooth and save battery.
 */
const POSES = { events: 5, event: 4.7, schedule: 4.35, pronites: 3.55, passes: 4.6, sponsors: 5.4, team: 4.15, faq: 5.25, prakriti: 3.9, pay: 4.45, '404': 3.2, login: 0.42, signup: 0.6, profile: 0.78, me: 4.2 };
const PAGE_UI = {
  events: mountEventBoard,
  event: mountEventDetails,
  schedule: mountSchedule,
  login: mountQuest,
  signup: mountQuest,
  'verify-email': mountAuth,
  'forgot-password': mountAuth,
  'reset-password': mountAuth,
  profile: mountAuth,
  me: mountMe,
  passes: mountPasses,
  pay: mountPayeeCheckout,
  sponsors: mountDirectory,
  team: mountDirectory,
};

export function mountGeneric(_app, page) {
  const u = POSES[page] ?? 5;
  const unmount = PAGE_UI[page]?.() ?? (() => {});
  return { ambient: true, targetU: () => u, frame() {}, destroy: unmount };
}
