/**
 * The sponsor pages (/sponsors/ and /sponsors/pay/). Everything here is content the IGNUS team owns:
 * edit this file, not the pages. Anything marked PLACEHOLDER must be replaced before launch.
 * Empty strings and nulls are hidden on the page, so a missing detail never shows as a blank.
 */

export type PastSponsor = {
  name: string;
  /** Logo in public/sponsors/ (e.g. '/sponsors/redbull.svg'). SVG or a transparent PNG/WebP works best. null shows a lettered sticker. */
  logo: string | null;
  /** The brand's website, opened in a new tab. */
  url?: string | null;
  /** The editions they backed, e.g. ['2024', '2025']. */
  editions?: string[];
  /** What they backed, e.g. 'Title sponsor', 'Pronite partner'. */
  role?: string;
};

/** PLACEHOLDER: the brands that backed earlier editions of IGNUS. Replace with the real list. */
export const PAST_SPONSORS: PastSponsor[] = Array.from({ length: 18 }, (_, i) => ({
  name: `Sponsor ${String(i + 1).padStart(2, '0')}`,
  logo: null,
  url: null,
  editions: [],
  role: '',
}));

/** True while PAST_SPONSORS is still the generated placeholder list. The page says so instead of pretending. */
export const SPONSORS_ARE_PLACEHOLDER = PAST_SPONSORS.every((s) => /^Sponsor \d+$/.test(s.name));

export type Head = {
  name: string;
  role: string;
  /** Photo in public/sponsors/heads/. null shows the initials on a portal badge. */
  photo: string | null;
  /** 10-digit Indian mobile, digits only. Shown as +91 xxxxx xxxxx; also used for the WhatsApp link. */
  phone: string;
  email: string;
  linkedin?: string;
};

/** PLACEHOLDER: the two heads of Marketing & Sponsorship. */
export const HEADS: Head[] = [
  { name: 'Name Surname', role: 'Head, Marketing & Sponsorship', photo: null, phone: '', email: '', linkedin: '' },
  { name: 'Name Surname', role: 'Head, Marketing & Sponsorship', photo: null, phone: '', email: '', linkedin: '' },
];

/**
 * Headline numbers. Leave value empty to hide a stat: only publish numbers the team can stand behind.
 * The page adds days, events and pronite nights itself from the site's own content.
 */
export const REACH: { value: string; label: string }[] = [
  { value: '', label: 'Footfall across the fest' }, // PLACEHOLDER, e.g. '40,000+'
  { value: '', label: 'Colleges in the crowd' }, // PLACEHOLDER
  { value: '', label: 'Social reach' }, // PLACEHOLDER, e.g. '2M+ impressions'
];

/** Where a partner's brand shows up. rarity doubles as the tier ladder (no prices on the page). */
export const LOADOUT: { name: string; line: string; rarity: 'legendary' | 'epic' | 'rare' }[] = [
  { name: 'Title naming', line: 'IGNUS ’27 presented by you, on every poster, stage and post.', rarity: 'legendary' },
  { name: 'Pronite presenting', line: 'Your name on the biggest nights, the giant screens and the crowd shots.', rarity: 'legendary' },
  { name: 'Flagship title', line: 'Own a flagship: dance, fashion, theatre or the battle of bands.', rarity: 'epic' },
  { name: 'Stage & screens', line: 'Backdrops, LED walls and stage wraps across every arena.', rarity: 'epic' },
  { name: 'Passes & wristbands', line: 'On every pass and wristband the crowd wears for four days.', rarity: 'epic' },
  { name: 'Stalls & sampling', line: 'A spot on the fest grounds to demo, sample and sign people up.', rarity: 'rare' },
  { name: 'Social campaigns', line: 'Collabs, reels and giveaways on the IGNUS handles.', rarity: 'rare' },
  { name: 'Campus Ambassadors', line: 'Reach other colleges through our ambassador network.', rarity: 'rare' },
  { name: 'Prakriti drives', line: 'Back our social wing’s tree, blood and education drives: CSR with real numbers.', rarity: 'rare' },
  { name: 'Merch & goodies', line: 'In the kits, the tees and the goodie bags people keep.', rarity: 'rare' },
];

/**
 * Payment portals. Sponsor and partner payments go through IIT Jodhpur's ERP, not this site.
 * url empty = the card shows "Portal link coming soon" and cannot be clicked.
 * Only https links are followed.
 */
export const PAY_PORTALS: { id: string; title: string; line: string; url: string; note?: string }[] = [
  {
    id: 'sponsorship',
    title: 'Sponsorship',
    line: 'Title, presenting, event and in-kind partners paying the amount in their agreement.',
    url: '', // PLACEHOLDER: the ERP payment link for sponsorship
    note: 'Use your agreement number as the payment reference.',
  },
  {
    id: 'stalls',
    title: 'Stalls & exhibitions',
    line: 'Brands and vendors booking a stall or exhibition space on the fest grounds.',
    url: '', // PLACEHOLDER
    note: 'Use your stall booking ID as the payment reference.',
  },
  {
    id: 'media',
    title: 'Advertising & media',
    line: 'Ads, social campaigns and media partnerships billed separately from sponsorship.',
    url: '', // PLACEHOLDER
    note: 'Use the invoice number we sent as the payment reference.',
  },
];
