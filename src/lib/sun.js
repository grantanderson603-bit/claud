// Sunrise / sunset for the golf cart legal-driving window.
// NOAA-style approximation — accurate to about a minute, which is plenty for a
// rule expressed as "half an hour before sunrise".

import { PROPERTY } from '../data/trip.js';
import { partsInET } from './time.js';

const RAD = Math.PI / 180;
const J2000 = 2451545.0;

function julianDayNumber(y, m, d) {
  // Fliegel–Van Flandern, valid for Gregorian dates.
  const a = Math.floor((14 - m) / 12);
  const yy = y + 4800 - a;
  const mm = m + 12 * a - 3;
  return (
    d +
    Math.floor((153 * mm + 2) / 5) +
    365 * yy +
    Math.floor(yy / 4) -
    Math.floor(yy / 100) +
    Math.floor(yy / 400) -
    32045
  );
}

function julianToDate(j) {
  return new Date((j - 2440587.5) * 86400000);
}

/**
 * @param {string} dateStr "YYYY-MM-DD" (local ET date)
 * @returns {{sunrise: Date, sunset: Date, solarNoon: Date}}
 */
export function sunTimes(dateStr, lat = PROPERTY.lat, lon = PROPERTY.lon) {
  const [y, m, d] = String(dateStr).split('-').map(Number);
  const jdn = julianDayNumber(y, m, d);
  const n = jdn - J2000 + 0.0008;

  const meanSolarNoon = n - lon / 360;
  const M = (357.5291 + 0.98560028 * meanSolarNoon) % 360;
  const C =
    1.9148 * Math.sin(M * RAD) + 0.02 * Math.sin(2 * M * RAD) + 0.0003 * Math.sin(3 * M * RAD);
  const lambda = (M + C + 180 + 102.9372) % 360;
  const jTransit =
    J2000 + meanSolarNoon + 0.0053 * Math.sin(M * RAD) - 0.0069 * Math.sin(2 * lambda * RAD);

  const sinDec = Math.sin(lambda * RAD) * Math.sin(23.44 * RAD);
  const cosDec = Math.cos(Math.asin(sinDec));

  const cosOmega =
    (Math.sin(-0.833 * RAD) - Math.sin(lat * RAD) * sinDec) / (Math.cos(lat * RAD) * cosDec);

  // Polar day/night guards — irrelevant in South Carolina, but cheap.
  if (cosOmega > 1 || cosOmega < -1) {
    const noon = julianToDate(jTransit);
    return { sunrise: null, sunset: null, solarNoon: noon };
  }

  const omega = Math.acos(cosOmega) / RAD;
  return {
    sunrise: julianToDate(jTransit - omega / 360),
    sunset: julianToDate(jTransit + omega / 360),
    solarNoon: julianToDate(jTransit),
  };
}

const HALF_HOUR = 30 * 60 * 1000;

/**
 * Legal golf cart window: half an hour before sunrise to half an hour after
 * sunset, expressed in ET wall time.
 */
export function cartWindow(dateStr) {
  const { sunrise, sunset } = sunTimes(dateStr);
  if (!sunrise || !sunset) return null;
  const start = new Date(sunrise.getTime() - HALF_HOUR);
  const end = new Date(sunset.getTime() + HALF_HOUR);
  return {
    sunrise,
    sunset,
    start,
    end,
    startText: etClock(start),
    endText: etClock(end),
    sunriseText: etClock(sunrise),
    sunsetText: etClock(sunset),
  };
}

export function isCartLegalNow(now = new Date(), dateStr = partsInET(now).date) {
  const w = cartWindow(dateStr);
  if (!w) return { legal: false, window: null };
  const t = now.getTime();
  return {
    legal: t >= w.start.getTime() && t <= w.end.getTime(),
    window: w,
    msUntilClose: w.end.getTime() - t,
    msUntilOpen: w.start.getTime() - t,
  };
}

function etClock(date) {
  const p = partsInET(date);
  const suffix = p.hour >= 12 ? 'PM' : 'AM';
  const hour = p.hour % 12 === 0 ? 12 : p.hour % 12;
  return `${hour}:${String(p.minute).padStart(2, '0')} ${suffix}`;
}
