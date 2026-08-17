// Core trip constants. Pure data — safe to import from the browser app,
// the .ics build script, and the serverless calendar feed.

export const TIMEZONE = 'America/New_York';

export const TRIP = {
  id: 'anderson-myrtle-2026',
  name: 'Anderson Family 2026 Myrtle Beach Trip',
  shortName: 'Myrtle 2026',
  startDate: '2026-08-17', // Monday, arrival
  endDate: '2026-08-23', // Sunday, checkout 11:00 AM
  checkout: { date: '2026-08-23', time: '11:00' },
  nights: 6,
};

export const PROPERTY = {
  name: 'Island Vista Resort',
  address: '6000 N Ocean Blvd, Myrtle Beach, SC 29577',
  lat: 33.7307,
  lon: -78.8467,
  website: 'https://www.islandvista.com/myrtle-beach-resort',
  phones: [
    { label: 'Front Desk', number: '843-449-6406', tel: '+18434496406' },
    { label: 'Spa', number: '843-808-1008', tel: '+18438081008' },
    { label: 'In-room operator', number: '0', tel: '0', note: 'Dial 0 from the room phone' },
  ],
};

// Family roster. Names are editable in Settings — these are the seed values.
export const DEFAULT_MEMBERS = [
  { id: 'm1', name: 'Grant', color: '#0E7C86', initials: 'G' },
  { id: 'm2', name: 'Guest 2', color: '#E4572E', initials: 'G2' },
  { id: 'm3', name: 'Guest 3', color: '#C9A227', initials: 'G3' },
  { id: 'm4', name: 'Guest 4', color: '#0B3A57', initials: 'G4' },
];

// Every day of the trip, in order.
export const TRIP_DAYS = [
  { date: '2026-08-17', label: 'Mon Aug 17', dayNum: 1, tag: 'Arrival' },
  { date: '2026-08-18', label: 'Tue Aug 18', dayNum: 2, tag: '' },
  { date: '2026-08-19', label: 'Wed Aug 19', dayNum: 3, tag: 'Pest control' },
  { date: '2026-08-20', label: 'Thu Aug 20', dayNum: 4, tag: 'Live music' },
  { date: '2026-08-21', label: 'Fri Aug 21', dayNum: 5, tag: 'Sundae Fundae' },
  { date: '2026-08-22', label: 'Sat Aug 22', dayNum: 6, tag: 'Live music' },
  { date: '2026-08-23', label: 'Sun Aug 23', dayNum: 7, tag: 'Checkout 11 AM' },
];

export const MAPS_QUERY = encodeURIComponent(PROPERTY.address);
