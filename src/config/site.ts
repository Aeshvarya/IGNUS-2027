/**
 * Site-wide settings. Everything marked PLACEHOLDER must be confirmed by the IGNUS team.
 * Links that point at the (future) backend go through src/lib/api, not here.
 */
export const SITE = {
  name: 'IGNUS ’27',
  shortName: 'IGNUS',
  edition: 2027,
  theme: 'The Isekai Shift',
  themeHi: 'अतींद्रिय भावांतर',
  college: 'IIT Jodhpur',
  tagline: 'Cross the berm and enter the magic circle.',
  description:
    'IGNUS ’27 · The Isekai Shift. The annual fest of IIT Jodhpur: four days where academic gravity switches off. Events, pronites, competitions and passes.',

  /** PLACEHOLDER dates (IST). Day 1 = start. Drives the countdown, schedule and schema.org data. */
  dates: {
    start: '2027-02-18T10:00:00+05:30',
    end: '2027-02-21T23:59:00+05:30',
    days: 4,
  },
  timezone: 'Asia/Kolkata',
  venue: {
    name: 'IIT Jodhpur',
    address: 'NH 62, Nagaur Road, Karwar, Jodhpur, Rajasthan 342030',
  },

  /** PLACEHOLDER social links. Empty strings are hidden. */
  social: {
    instagram: '',
    youtube: '',
    linkedin: '',
    x: '',
  },
  email: '',
} as const;

/** Feature switches. posters: Lite-mode stills exist in public/posters/ (scripts/render-posters.mjs). */
export const FEATURES = {
  posters: true,
} as const;

export type NavItem = { href: string; label: string; short?: string };

/** Primary nav (top HUD): the four main pages. The pause menu lists everything. */
export const NAV: NavItem[] = [
  { href: '/events/', label: 'Events' },
  { href: '/events/igmun/', label: 'IGMUN' },
  { href: '/schedule/', label: 'Schedule' },
  { href: '/passes/', label: 'Passes' },
];

export const MENU: NavItem[] = [
  { href: '/', label: 'Home', short: 'Spawn point' },
  { href: '/events/', label: 'Events', short: 'Quest board' },
  { href: '/events/igmun/', label: 'IGMUN', short: 'Model United Nations' },
  { href: '/schedule/', label: 'Schedule', short: 'Four-day timeline' },
  { href: '/passes/', label: 'Passes', short: 'Entry tokens' },
  { href: '/events/#rulebook', label: 'Rulebook', short: 'Read before you register' },
  { href: '/prakriti/', label: 'Prakriti', short: 'Our social wing' },
  { href: '/ca/', label: 'Campus Ambassador', short: 'Represent IGNUS' },
  { href: '/pronites/', label: 'Pronites', short: 'Boss encounters' },
  { href: '/sponsors/', label: 'Sponsors', short: 'Allies' },
  { href: '/team/', label: 'Team', short: 'Game masters' },
  { href: '/faq/', label: 'FAQ & Contact', short: 'Help desk' },
  { href: '/me/', label: 'My profile', short: 'Pass and events' },
  { href: '/login/', label: 'Log in', short: 'Player account' },
];

/** Sections of the Events page, in order (the line-up is src/content/lineup.json). */
export const EVENT_SECTIONS = [
  { id: 'flagship', title: 'Flagship', blurb: 'The big five. Biggest stages, biggest crowds, the trophies everyone wants.', color: 'var(--acid)' },
  { id: 'cultural', title: 'Cultural', blurb: 'Club competitions in dance, music, drama, art, words, quizzing, film and fashion. Open a club to see every event inside.', color: 'var(--rani)' },
  { id: 'informal', title: 'Informal', blurb: 'Drop-in fun around campus all four days. Just turn up.', color: 'var(--saffron)' },
  { id: 'pronite', title: 'Pronite', blurb: 'The nights of IGNUS.', color: 'var(--portal)' },
  { id: 'online', title: 'Online', blurb: 'Compete from anywhere, before the fest begins.', color: 'var(--jodhpur)' },
] as const;
export type EventSectionId = (typeof EVENT_SECTIONS)[number]['id'];

/** Prakriti, the social wing of IGNUS (home section + /prakriti/ page). Numbers are from past editions. */
export const PRAKRITI = {
  slogan: 'Srishti Samarthan Sadbhawana',
  sloganMeaning: 'Creation, support and goodwill',
  intro: 'Prakriti is the social wing of IGNUS. The sense of social upliftment boosts our efforts to bring a change in society through our social drive. We profess what we follow.',
  about: [
    'Prakriti, which translates to “nature”, is IGNUS’ social service wing. Working to inspire the youthful masses, Prakriti aims to improve society one action at a time, be it through tree plantations or blood donations.',
    'Our slogan, Srishti Samarthan Sadbhawana (creation, support and goodwill), names the three pillars Prakriti was founded on.',
    'As we create opportunities for the youth to support one another and give back to their community, Prakriti leads by example and practises what it preaches. Through altruism and gratitude, and through our workshops and events, we hope to light up the future of the country one person at a time.',
  ],
  drives: [
    'Tree Plantations', 'Student Programs', 'Heart Check-up Awareness Seminar', 'Dustbin Program',
    'Financial Literacy Awareness Camp', 'Free Eye Check-up', 'Poster Competition', 'T-Shirt Painting Competition',
    'Nukkad', 'Workshop for Labourers’ Children', 'Sustainability Event', 'Orphanage Visit Camp',
  ],
  achievements: [
    { value: '6000+', label: 'Trees planted' },
    { value: '1000+', label: 'Blood donations' },
    { value: '2000+', label: 'Food donations' },
    { value: '1500+', label: 'Online participations' },
    { value: '500+', label: 'Participants in Balsa Camp' },
    { value: '200+', label: 'Sanitary pads distributed' },
    { value: '200+', label: 'Dustbins distributed' },
    { value: '50+', label: 'Free educational camps' },
    { value: '20+', label: 'Orphanage visits' },
  ],
  /** Photos in public/prakriti/gallery/ ({ src, alt }). The gallery is hidden while this is empty. */
  gallery: [] as { src: string; alt: string }[],
  /** PLACEHOLDER contact for this year's Prakriti coordinators. Empty strings are hidden. */
  contact: { name: '', phone: '', email: '' },
};

/** The five player classes. Colours match tokens.css. */
export const AVATARS = {
  performer: { name: 'Performer', color: '#ff2e93', token: '--rani', line: 'Owns the stage.', where: 'Main stage · dance floors · open mics' },
  artist: { name: 'Artist', color: '#ff8a1f', token: '--saffron', line: 'Leaves colour on every wall.', where: 'Live art · graffiti walls · installations' },
  competitor: { name: 'Competitor', color: '#dcff3c', token: '--acid', line: 'Here for the win.', where: 'Competitions · tournaments · gaming arenas' },
  strategist: { name: 'Strategist', color: '#6f8cff', token: '--jodhpur', line: 'Plays the long game.', where: 'Quizzes · puzzles · treasure hunts' },
  spellcaster: { name: 'Spellcaster', color: '#5ef2ff', token: '--portal', line: 'Finds what is around the next corner.', where: 'Workshops · hidden corridors · late nights' },
} as const;
export type AvatarKey = keyof typeof AVATARS;
export const AVATAR_KEYS = Object.keys(AVATARS) as AvatarKey[];

/** Event categories, read as a game (from the handoff's quest log). */
export const CATEGORIES = {
  boss: { label: 'Boss encounter', plural: 'Boss encounters', blurb: 'Headline events. Big crowds, big stages, one shot at it.' },
  side: { label: 'Side quest', plural: 'Side quests', blurb: 'Competitions across music, dance, art, quizzing and more.' },
  workshop: { label: 'Skill tree', plural: 'Skill trees', blurb: 'Workshops and masterclasses. Level up something new.' },
  discovery: { label: 'Rare discovery', plural: 'Rare discoveries', blurb: 'Installations and informals placed around campus.' },
} as const;
export type CategoryKey = keyof typeof CATEGORIES;

/** Sticker class and accent colour per category. */
export const CATEGORY_STYLE: Record<CategoryKey, readonly [string, string]> = {
  boss: ['s-rani', 'var(--rani)'],
  side: ['', 'var(--acid)'],
  workshop: ['s-cyan', 'var(--portal)'],
  discovery: ['s-saffron', 'var(--saffron)'],
};
