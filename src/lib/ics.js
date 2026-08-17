// RFC 5545 calendar generation. Runs unchanged in the browser, in the build
// script, and inside the serverless feed handler — so every path produces
// byte-identical output for the same input.

import { TIMEZONE, TRIP, PROPERTY } from '../data/trip.js';

const PRODID = '-//Anderson Family//Myrtle Beach 2026//EN';
const UID_DOMAIN = 'anderson-myrtle-2026.trip';

/** VTIMEZONE for America/New_York (US DST rules in force for 2026). */
const VTIMEZONE = [
  'BEGIN:VTIMEZONE',
  `TZID:${TIMEZONE}`,
  'X-LIC-LOCATION:America/New_York',
  'BEGIN:DAYLIGHT',
  'TZOFFSETFROM:-0500',
  'TZOFFSETTO:-0400',
  'TZNAME:EDT',
  'DTSTART:19700308T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=3;BYDAY=2SU',
  'END:DAYLIGHT',
  'BEGIN:STANDARD',
  'TZOFFSETFROM:-0400',
  'TZOFFSETTO:-0500',
  'TZNAME:EST',
  'DTSTART:19701101T020000',
  'RRULE:FREQ=YEARLY;BYMONTH=11;BYDAY=1SU',
  'END:STANDARD',
  'END:VTIMEZONE',
];

function pad(n) {
  return String(n).padStart(2, '0');
}

function dateOnly(dateStr) {
  return String(dateStr).replace(/-/g, '');
}

function localStamp(dateStr, timeStr) {
  const [hh = '00', mm = '00'] = String(timeStr || '00:00').split(':');
  return `${dateOnly(dateStr)}T${pad(Number(hh))}${pad(Number(mm))}00`;
}

function utcStamp(date = new Date()) {
  return (
    `${date.getUTCFullYear()}${pad(date.getUTCMonth() + 1)}${pad(date.getUTCDate())}` +
    `T${pad(date.getUTCHours())}${pad(date.getUTCMinutes())}${pad(date.getUTCSeconds())}Z`
  );
}

function nextDay(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

/** Escape per RFC 5545 §3.3.11. */
function esc(value = '') {
  return String(value)
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/**
 * Fold to 75 octets. Counts UTF-8 bytes and never splits a code point, so the
 * emoji in event titles survive the trip through Apple Calendar.
 */
export function foldLine(line) {
  const chars = Array.from(line);
  const out = [];
  let current = '';
  let bytes = 0;
  for (const ch of chars) {
    const size = byteLength(ch);
    const limit = out.length === 0 ? 74 : 73; // continuation lines carry a leading space
    if (bytes + size > limit) {
      out.push(current);
      current = ch;
      bytes = size;
    } else {
      current += ch;
      bytes += size;
    }
  }
  out.push(current);
  return out.map((seg, i) => (i === 0 ? seg : ` ${seg}`)).join('\r\n');
}

function byteLength(ch) {
  const code = ch.codePointAt(0);
  if (code < 0x80) return 1;
  if (code < 0x800) return 2;
  if (code < 0x10000) return 3;
  return 4;
}

function endTimeFor(event) {
  if (event.end) return event.end;
  const [h, m] = String(event.start || '09:00').split(':').map(Number);
  const total = h * 60 + m + 60;
  return `${pad(Math.floor(total / 60) % 24)}:${pad(total % 60)}`;
}

function descriptionFor(event) {
  const bits = [];
  if (event.notes) bits.push(event.notes);
  if (event.timeTBD) bits.push('⏱ Time not confirmed — verify before you plan around this.');
  if (event.unconfirmed) bits.push('⏱ Time is the standard, not a confirmation.');
  if (event.who?.length) bits.push(`Who: ${event.who.join(', ')}`);
  if (event.conflict) bits.push(`Conflict: ${event.conflict}`);
  bits.push(`— ${TRIP.name}`);
  return bits.join('\n\n');
}

/** One VEVENT as an array of unfolded lines. */
export function eventLines(event, { stamp = utcStamp(), alarms = true } = {}) {
  const lines = ['BEGIN:VEVENT'];
  lines.push(`UID:${event.id}@${UID_DOMAIN}`);
  lines.push(`DTSTAMP:${stamp}`);
  const seq = event.updatedAt ? Math.floor(new Date(event.updatedAt).getTime() / 1000) % 100000 : 0;
  lines.push(`SEQUENCE:${seq}`);

  if (event.allDay || event.timeTBD) {
    lines.push(`DTSTART;VALUE=DATE:${dateOnly(event.date)}`);
    lines.push(`DTEND;VALUE=DATE:${dateOnly(nextDay(event.endDate || event.date))}`);
  } else {
    lines.push(`DTSTART;TZID=${TIMEZONE}:${localStamp(event.date, event.start)}`);
    lines.push(
      `DTEND;TZID=${TIMEZONE}:${localStamp(event.endDate || event.date, endTimeFor(event))}`
    );
  }

  lines.push(`SUMMARY:${esc(event.title)}`);
  lines.push(`LOCATION:${esc(event.location || PROPERTY.address)}`);
  lines.push(`DESCRIPTION:${esc(descriptionFor(event))}`);
  lines.push(`CATEGORIES:${esc((event.kind || 'trip').toUpperCase())}`);
  if (event.url) lines.push(`URL:${esc(event.url)}`);
  lines.push(event.kind === 'alert' ? 'PRIORITY:1' : 'PRIORITY:5');
  lines.push('TRANSP:OPAQUE');

  if (alarms && !event.allDay && !event.timeTBD && ALARM_KINDS.has(event.kind)) {
    lines.push('BEGIN:VALARM');
    lines.push('ACTION:DISPLAY');
    lines.push(`TRIGGER:${event.kind === 'alert' ? '-PT12H' : '-PT30M'}`);
    lines.push(`DESCRIPTION:${esc(event.title)}`);
    lines.push('END:VALARM');
    if (event.kind === 'alert') {
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push('TRIGGER:-PT30M');
      lines.push(`DESCRIPTION:${esc(event.title)}`);
      lines.push('END:VALARM');
    }
  }

  lines.push('END:VEVENT');
  return lines;
}

const ALARM_KINDS = new Set(['alert', 'logistics', 'resort', 'sports']);

/**
 * Build a complete .ics document.
 * @param {Array} events
 * @param {{name?:string, ttlMinutes?:number, alarms?:boolean}} opts
 */
export function buildCalendar(events, opts = {}) {
  const { name = TRIP.name, ttlMinutes = 60, alarms = true } = opts;
  const stamp = utcStamp();
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    `PRODID:${PRODID}`,
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    `X-WR-CALNAME:${esc(name)}`,
    `X-WR-CALDESC:${esc(`${TRIP.name} · ${PROPERTY.name}, ${PROPERTY.address}`)}`,
    `X-WR-TIMEZONE:${TIMEZONE}`,
    `REFRESH-INTERVAL;VALUE=DURATION:PT${ttlMinutes}M`,
    `X-PUBLISHED-TTL:PT${ttlMinutes}M`,
    ...VTIMEZONE,
  ];

  for (const event of events) {
    if (event.icsExclude || event.hidden) continue;
    lines.push(...eventLines(event, { stamp, alarms }));
  }

  lines.push('END:VCALENDAR');
  return `${lines.map(foldLine).join('\r\n')}\r\n`;
}

/** Single-event .ics — used by the per-event download buttons. */
export function buildSingleEvent(event) {
  return buildCalendar([event], { name: event.title });
}

export function icsFilename(label) {
  return `${String(label)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'event'}.ics`;
}

/** Browser-only: hand the file to iOS, which opens it straight into Calendar. */
export function downloadIcs(content, filename) {
  const blob = new Blob([content], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.rel = 'noopener';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
