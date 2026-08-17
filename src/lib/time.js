// All trip logic runs on America/New_York wall-clock time regardless of where
// the phone actually is. These helpers convert between ET wall time and real
// instants without pulling in a date library.

import { TIMEZONE } from '../data/trip.js';

const PART_FMT = new Intl.DateTimeFormat('en-US', {
  timeZone: TIMEZONE,
  hourCycle: 'h23',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  second: '2-digit',
  weekday: 'short',
});

const WEEKDAY_INDEX = { Sun: 0, Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6 };

export const WEEKDAY_LONG = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export const MONTH_SHORT = [
  'Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
  'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec',
];

/** Wall-clock parts of `date` as observed in America/New_York. */
export function partsInET(date = new Date()) {
  const out = {};
  for (const p of PART_FMT.formatToParts(date)) {
    if (p.type === 'literal') continue;
    out[p.type] = p.value;
  }
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour),
    minute: Number(out.minute),
    second: Number(out.second),
    weekday: WEEKDAY_INDEX[out.weekday],
    date: `${out.year}-${out.month}-${out.day}`,
    time: `${out.hour}:${out.minute}`,
  };
}

/** Milliseconds to add to a UTC instant to read it as ET wall time (negative). */
function zoneOffsetMs(date) {
  const p = partsInET(date);
  const asIfUTC = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asIfUTC - date.getTime();
}

/** "2026-08-19" + "08:00" (ET wall time) → the real instant. */
export function etToInstant(dateStr, timeStr = '00:00') {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const [hh, mm] = String(timeStr).split(':').map(Number);
  const guess = Date.UTC(y, m - 1, d, hh || 0, mm || 0, 0);
  // Two passes settle DST boundaries.
  let offset = zoneOffsetMs(new Date(guess));
  offset = zoneOffsetMs(new Date(guess - offset));
  return new Date(guess - offset);
}

/** Current ET date as "YYYY-MM-DD". */
export function todayET(now = new Date()) {
  return partsInET(now).date;
}

/** Minutes since midnight ET. */
export function minutesNowET(now = new Date()) {
  const p = partsInET(now);
  return p.hour * 60 + p.minute;
}

export function toMinutes(hhmm) {
  if (!hhmm) return null;
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

/** "17:30" → "5:30 PM" */
export function fmtTime(hhmm) {
  if (!hhmm) return '';
  const [h, m] = String(hhmm).split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return m === 0 ? `${hour} ${suffix}` : `${hour}:${String(m).padStart(2, '0')} ${suffix}`;
}

/** "17:30" → "5:30" with a separate suffix, for typographic layouts. */
export function splitTime(hhmm) {
  if (!hhmm) return { value: '', suffix: '' };
  const [h, m] = String(hhmm).split(':').map(Number);
  const suffix = h >= 12 ? 'PM' : 'AM';
  const hour = h % 12 === 0 ? 12 : h % 12;
  return { value: m === 0 ? `${hour}` : `${hour}:${String(m).padStart(2, '0')}`, suffix };
}

/** "2026-08-19" → { weekday: "Wednesday", short: "Wed", md: "Aug 19", dow: 3 } */
export function describeDate(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const dow = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return {
    dow,
    weekday: WEEKDAY_LONG[dow],
    short: WEEKDAY_LONG[dow].slice(0, 3),
    md: `${MONTH_SHORT[m - 1]} ${d}`,
    long: `${WEEKDAY_LONG[dow]}, ${MONTH_SHORT[m - 1]} ${d}`,
  };
}

export function addDays(dateStr, delta) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + delta);
  return t.toISOString().slice(0, 10);
}

export function daysBetween(a, b) {
  const [ay, am, ad] = String(a).split('-').map(Number);
  const [by, bm, bd] = String(b).split('-').map(Number);
  return Math.round((Date.UTC(by, bm - 1, bd) - Date.UTC(ay, am - 1, ad)) / 86400000);
}

/** Break a millisecond duration into d/h/m/s for countdowns. */
export function breakdown(ms) {
  const clamped = Math.max(0, ms);
  const totalSeconds = Math.floor(clamped / 1000);
  return {
    expired: ms <= 0,
    days: Math.floor(totalSeconds / 86400),
    hours: Math.floor((totalSeconds % 86400) / 3600),
    minutes: Math.floor((totalSeconds % 3600) / 60),
    seconds: totalSeconds % 60,
    totalHours: Math.floor(totalSeconds / 3600),
  };
}

export function fmtCountdown(ms, { compact = false } = {}) {
  const b = breakdown(ms);
  if (b.expired) return 'now';
  if (b.days > 0) return compact ? `${b.days}d ${b.hours}h` : `${b.days}d ${b.hours}h ${b.minutes}m`;
  if (b.hours > 0) return `${b.hours}h ${b.minutes}m`;
  if (b.minutes > 0) return compact ? `${b.minutes}m` : `${b.minutes}m ${b.seconds}s`;
  return `${b.seconds}s`;
}

/** Live clock string in ET, e.g. "3:07:22 PM". */
export function clockET(now = new Date()) {
  const p = partsInET(now);
  const suffix = p.hour >= 12 ? 'PM' : 'AM';
  const hour = p.hour % 12 === 0 ? 12 : p.hour % 12;
  return `${hour}:${String(p.minute).padStart(2, '0')}:${String(p.second).padStart(2, '0')} ${suffix}`;
}
