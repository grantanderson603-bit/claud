// "Tonight's recommendation" — one opinionated suggestion per day, aware of
// what is actually open and what is happening on property.

import { describeDate } from './time.js';

const BY_DATE = {
  '2026-08-17': {
    title: "Arrival night: Captain's Lounge, then the beach",
    why: 'The Cypress Room does not serve dinner on Mondays. The lounge is open until 10 PM, room delivery until 9 PM, and happy hour runs 4–7 PM. Unpack, eat easy, walk the beach.',
    tag: 'Low effort',
    action: { label: 'See dining hours', href: '#/resort' },
  },
  '2026-08-18': {
    title: 'Pelicans opener vs Fayetteville — then prep for pest control',
    why: 'The homestand starts tonight at Pelicans Ballpark (13 min away). Verify first pitch on milb.com first. Back at the room, tidy up: technicians come through 8 AM–4 PM tomorrow.',
    tag: 'Get out',
    action: { label: 'Pelicans + tickets', href: '#/explore' },
  },
  '2026-08-19': {
    title: 'Beach day by force — then Cypress Room dinner with Glenn Taylor',
    why: 'Pest control owns the room 8 AM–4 PM, so make it a pool and ocean day. Dinner service resumes 5:30–9 PM with live guitar in the dining room.',
    tag: 'Out of the room',
    action: { label: 'Pest control details', href: '#/resort' },
  },
  '2026-08-20': {
    title: 'Kevin Shiels on the pool deck',
    why: 'He plays the pool deck Thursdays and Saturdays. Set time is not posted — ask the Tiki Hut before it closes at 4 PM. Pair it with happy hour, 4–7 PM.',
    tag: 'On property',
    action: { label: "Tonight's schedule", href: '#/plan' },
  },
  '2026-08-21': {
    title: 'Sundae Fundae at 1 PM, MarshWalk after dark',
    why: 'Free ice cream bar in the lounge, 1–3 PM, rental guests only. For the evening, Murrells Inlet MarshWalk is 30 minutes south and most restaurants have live bands.',
    tag: 'Free + live music',
    action: { label: 'MarshWalk and more', href: '#/explore' },
  },
  '2026-08-22': {
    title: "Ed's Dinosaurs Live at the ballpark — arrive early",
    why: 'First 1,000 fans get a Hawaiian shirt. Confirm first pitch on milb.com, get there early for the giveaway, and settle the folio + return every pool towel when you get back.',
    tag: 'Biggest night',
    action: { label: 'Towel count', href: '#/towels' },
  },
  '2026-08-23': {
    title: 'Checkout at 11 AM — breakfast first',
    why: 'Cypress Room breakfast runs 7:30–10:30 AM, which leaves exactly enough margin. Dial 0 for contactless checkout. The Sunday Family Dinner is 5–8 PM tonight, six hours after you have to be gone.',
    tag: 'Departure',
    action: { label: 'Checkout checklist', href: '#/resort' },
  },
};

export function recommendationFor(dateStr) {
  const rec = BY_DATE[dateStr];
  if (rec) return rec;
  const d = describeDate(dateStr);
  return {
    title: `${d.weekday} is yours to plan`,
    why: 'Nothing scheduled on property. Add something to the itinerary so the whole family sees it.',
    tag: 'Open',
    action: { label: 'Add to itinerary', href: '#/plan' },
  };
}
