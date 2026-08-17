// Island Vista Resort reference data — the offline source of truth.
// Hours use 24h "HH:MM" strings in America/New_York. days: 0=Sun … 6=Sat.

export const ALL_DAYS = [0, 1, 2, 3, 4, 5, 6];

export const VENUES = [
  {
    id: 'cypress-breakfast',
    name: 'Cypress Room — Breakfast',
    category: 'Dining',
    blurb: 'Dine-in, take-out, or room delivery.',
    hours: [{ days: ALL_DAYS, open: '07:30', close: '10:30' }],
    hoursText: 'Daily 7:30–10:30 AM',
    tags: ['breakfast', 'cypress', 'room delivery'],
  },
  {
    id: 'cypress-dinner',
    name: 'Cypress Room — Dinner',
    category: 'Dining',
    blurb: 'Full dinner service. No dinner service Sunday or Monday.',
    hours: [{ days: [2, 3, 4, 5, 6], open: '17:30', close: '21:00' }],
    hoursText: 'Tue–Sat 5:30–9:00 PM · closed Sun & Mon',
    warn: 'No full dinner service Sun–Mon — that covers arrival night (Mon Aug 17) and checkout day.',
    tags: ['dinner', 'cypress'],
  },
  {
    id: 'captains-lounge',
    name: "Captain's Lounge",
    category: 'Dining',
    blurb: 'Bar and lounge menu. Happy hour every day 4–7 PM.',
    hours: [{ days: ALL_DAYS, open: '12:00', close: '22:00' }],
    hoursText: 'Daily 12:00 PM–10:00 PM',
    tags: ['bar', 'lounge', 'happy hour', 'drinks'],
  },
  {
    id: 'happy-hour',
    name: "Happy Hour — Captain's Lounge",
    category: 'Dining',
    blurb: 'Daily happy hour pricing in the lounge.',
    hours: [{ days: ALL_DAYS, open: '16:00', close: '19:00' }],
    hoursText: 'Daily 4:00–7:00 PM',
    tags: ['happy hour', 'drinks', 'deal'],
  },
  {
    id: 'room-delivery',
    name: 'Room Delivery',
    category: 'Dining',
    blurb: 'Food delivered to the suite. Dial 0.',
    hours: [{ days: ALL_DAYS, open: '12:00', close: '21:00' }],
    hoursText: 'Daily 12:00–9:00 PM',
    tags: ['room service', 'delivery'],
  },
  {
    id: 'tiki-hut',
    name: "Poolside Tiki Hut (Sandpiper's Tiki Bar)",
    category: 'Dining',
    blurb: 'Poolside food and drinks — weather permitting.',
    hours: [{ days: ALL_DAYS, open: '11:00', close: '16:00' }],
    hoursText: 'Daily 11:00 AM–4:00 PM (weather permitting)',
    weatherDependent: true,
    tags: ['pool', 'tiki', 'bar', 'sandpipers'],
  },
];

export const MENU_NOTE =
  'Pizza and Tiki Hut menus are available daily. Cypress Lounge and Cypress Dinner menus run Wed–Sat during dinner hours.';

export const RESORT_EVENTS = [
  {
    id: 'sundae-fundae',
    name: 'Friday Sundae Fundae Ice Cream Bar',
    when: 'Every Friday, 1–3 PM',
    location: "Captain's Lounge",
    tripDate: '2026-08-21',
    status: 'during-trip',
  },
  {
    id: 'sunday-family-dinner',
    name: 'Sunday Family Dinner Special',
    when: 'Every Sunday, 5–8 PM',
    location: 'Cypress Room',
    tripDate: '2026-08-23',
    status: 'conflict',
    conflict:
      'Checkout is 11:00 AM on Sun Aug 23 — this dinner starts six hours after you have to be out.',
  },
  {
    id: 'end-of-summer-bash',
    name: 'End of Summer Bash',
    when: 'Saturday, Aug 29 — carnival-themed food, games & entertainment',
    location: 'Resort',
    tripDate: '2026-08-29',
    status: 'missed',
    conflict: 'Six days after departure. You will not be here for this one.',
  },
];

export const RESORT_EVENTS_NOTE = 'Resort activities are exclusive to Island Vista rental guests.';

export const LIVE_MUSIC = [
  {
    id: 'glenn-taylor',
    artist: 'Glenn Taylor',
    instrument: 'Guitar',
    where: 'Dining Room',
    when: 'During dinner hours',
    days: [2, 3, 4, 5, 6],
    tripDates: ['2026-08-18', '2026-08-19', '2026-08-20', '2026-08-21', '2026-08-22'],
    timeTBD: true,
  },
  {
    id: 'kevin-shiels',
    artist: 'Kevin Shiels',
    instrument: 'Guitar',
    where: 'Pool deck',
    when: 'Thursdays & Saturdays',
    days: [4, 6],
    tripDates: ['2026-08-20', '2026-08-22'],
    timeTBD: true,
  },
];

export const PEST_CONTROL = {
  id: 'pest-control',
  title: 'Mandatory pest control inspection',
  date: '2026-08-19',
  start: '08:00',
  end: '16:00',
  floors: '2nd, 3rd and 4th',
  signedBy: 'Steve Chapman, Hotel General Manager',
  details: [
    'Certified technicians perform an insect inspection once every three months.',
    'Mandatory for ALL units during the posted window.',
    '"Do Not Disturb" signs will NOT be honored for this inspection.',
    'It only takes a few minutes. Call the front desk with questions.',
  ],
  reminders: [
    { at: '2026-08-18T20:00', label: 'Night before: tidy up, secure valuables, plan to be out 8–4' },
    { at: '2026-08-19T07:00', label: 'Morning of: technicians start at 8:00 AM' },
  ],
};

export const HOUSEKEEPING = {
  title: 'Housekeeping',
  points: [
    'Light service daily — towels exchanged and trash removed.',
    'Stays of 5+ nights get a mid-week service. This trip is 6 nights, so you qualify.',
    'Use the "Do Not Disturb" sign to opt out of service (does NOT apply to pest control).',
    'Used towels go in the blue bag from the master bathroom — place it outside the door.',
    'Dial 0 for towel/linen replacement or any housekeeping request.',
  ],
};

export const POOL_TOWELS = {
  title: 'Pool towels — the $15 trap',
  holdAmount: 15,
  points: [
    'The towel dispenser is near the outdoor hot tub. Every towel is RFID-chipped.',
    'Each towel checked out places a temporary $15 hold on the reservation.',
    'Returning a towel to the "Return" bin removes that charge — close the door properly or it will not register.',
    'Only UNRETURNED towels are actually charged.',
    'Any towel charges must be settled before checkout.',
  ],
};

export const WIFI = {
  network: 'Contractdata_IslandVista',
  password: null,
  note: 'Open network, free, no password. If it will not connect, join whichever Island Vista network has the strongest signal.',
};

export const SMOKING = {
  policy: 'Non-smoking resort — smoking or vaping in rooms or on balconies means a fine and/or eviction.',
  designatedArea:
    'Ground floor of the parking garage near the Tiki Hut. It has seating and a flat screen TV.',
};

export const VENDING = {
  beverage: 'Floors 5 and 11',
  snack: 'Floor 9',
  directions: 'Left out of the elevator lobby, first door on the left.',
  ice: 'Every floor lobby — right out of the elevator lobby, through the glass door on the right.',
};

export const CHECKOUT = {
  date: '2026-08-23',
  time: '11:00',
  points: [
    'Checkout is 11:00 AM on Sunday, Aug 23.',
    'Contactless checkout: dial 0 when you leave.',
    'Settle any balance the night before, or at the front desk in the morning.',
    'Return room keys to the front desk or leave them in the room.',
    'Pool bands are yours to keep.',
  ],
};

export const AMENITIES = [
  { name: 'Two oceanfront pools', icon: '🏊' },
  { name: 'Indoor lazy river', icon: '🌀' },
  { name: 'Multiple hot tubs', icon: '♨️' },
  { name: 'Tanning deck and lawn', icon: '🌴' },
  { name: 'Fitness center', icon: '🏋️' },
  { name: 'Complimentary covered parking', icon: '🅿️' },
  { name: 'EV charging', icon: '🔌' },
  { name: 'Onsite golf directors, 100+ area courses', icon: '⛳' },
];
