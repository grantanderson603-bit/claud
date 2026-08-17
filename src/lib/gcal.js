// Google Calendar "Add to Calendar" template URLs — the secondary path for
// whoever in the family lives in Google Calendar instead of Apple Calendar.

import { TIMEZONE, TRIP, PROPERTY } from '../data/trip.js';

function compact(dateStr, timeStr) {
  const [hh = '00', mm = '00'] = String(timeStr || '00:00').split(':');
  return `${String(dateStr).replace(/-/g, '')}T${hh.padStart(2, '0')}${mm.padStart(2, '0')}00`;
}

function nextDay(dateStr) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10).replace(/-/g, '');
}

function endTimeFor(event) {
  if (event.end) return event.end;
  const [h, m] = String(event.start || '09:00').split(':').map(Number);
  const total = h * 60 + m + 60;
  return `${String(Math.floor(total / 60) % 24).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function googleCalendarUrl(event) {
  const dates =
    event.allDay || event.timeTBD
      ? `${String(event.date).replace(/-/g, '')}/${nextDay(event.endDate || event.date)}`
      : `${compact(event.date, event.start)}/${compact(event.endDate || event.date, endTimeFor(event))}`;

  const details = [
    event.notes,
    event.timeTBD ? 'Time not confirmed — verify before planning around this.' : '',
    event.who?.length ? `Who: ${event.who.join(', ')}` : '',
    `— ${TRIP.name}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: event.title,
    dates,
    details,
    location: event.location || PROPERTY.address,
    ctz: TIMEZONE,
  });

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

/** Subscribe-by-URL page for Google Calendar ("Other calendars → From URL"). */
export function googleSubscribeUrl(feedHttpsUrl) {
  return `https://calendar.google.com/calendar/r/settings/addbyurl?cid=${encodeURIComponent(feedHttpsUrl)}`;
}
