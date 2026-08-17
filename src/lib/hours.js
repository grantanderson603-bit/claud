// "Open Now" computation for resort venues, evaluated in America/New_York.

import { partsInET, fmtTime, WEEKDAY_LONG } from './time.js';

const DAY = 24 * 60;

function windowsForDay(venue, dow) {
  return (venue.hours || []).filter((h) => h.days.includes(dow));
}

/**
 * @returns {{open:boolean, state:'open'|'closing-soon'|'opens-later'|'closed-today',
 *            label:string, detail:string, minutesUntilClose:number|null,
 *            minutesUntilOpen:number|null}}
 */
export function venueStatus(venue, now = new Date()) {
  const p = partsInET(now);
  const dow = p.weekday;
  const mins = p.hour * 60 + p.minute;

  const today = windowsForDay(venue, dow);

  for (const w of today) {
    const open = toMin(w.open);
    const close = toMin(w.close);
    const overnight = close <= open;
    const inWindow = overnight ? mins >= open || mins < close : mins >= open && mins < close;
    if (inWindow) {
      const untilClose = (overnight && mins >= open ? close + DAY : close) - mins;
      return {
        open: true,
        state: untilClose <= 60 ? 'closing-soon' : 'open',
        label: untilClose <= 60 ? 'Closing soon' : 'Open now',
        detail:
          untilClose <= 60
            ? `Closes at ${fmtTime(w.close)} · ${untilClose} min`
            : `Open until ${fmtTime(w.close)}`,
        minutesUntilClose: untilClose,
        minutesUntilOpen: null,
      };
    }
  }

  const laterToday = today
    .map((w) => toMin(w.open))
    .filter((openMin) => openMin > mins)
    .sort((a, b) => a - b)[0];

  if (laterToday != null) {
    const untilOpen = laterToday - mins;
    return {
      open: false,
      state: 'opens-later',
      label: untilOpen <= 90 ? `Opens in ${untilOpen}m` : 'Opens later',
      detail: `Opens at ${fmtTime(minToHHMM(laterToday))}`,
      minutesUntilClose: null,
      minutesUntilOpen: untilOpen,
    };
  }

  // Walk forward up to a week for the next opening.
  for (let i = 1; i <= 7; i += 1) {
    const nextDow = (dow + i) % 7;
    const w = windowsForDay(venue, nextDow).sort((a, b) => toMin(a.open) - toMin(b.open))[0];
    if (w) {
      const dayLabel = i === 1 ? 'tomorrow' : WEEKDAY_LONG[nextDow];
      return {
        open: false,
        state: 'closed-today',
        label: 'Closed',
        detail: `Opens ${dayLabel} at ${fmtTime(w.open)}`,
        minutesUntilClose: null,
        minutesUntilOpen: null,
      };
    }
  }

  return {
    open: false,
    state: 'closed-today',
    label: 'Closed',
    detail: 'No hours listed',
    minutesUntilClose: null,
    minutesUntilOpen: null,
  };
}

function toMin(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

function minToHHMM(mins) {
  return `${String(Math.floor(mins / 60)).padStart(2, '0')}:${String(mins % 60).padStart(2, '0')}`;
}
