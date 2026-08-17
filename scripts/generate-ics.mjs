// Writes the pre-generated baseline itinerary to public/ so the app can offer a
// static download and the service worker can cache it for offline use.
//
//   npm run gen:ics

import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCalendar } from '../src/lib/ics.js';
import { BASELINE_EVENTS } from '../src/data/itinerary.js';
import { TRIP } from '../src/data/trip.js';

const here = dirname(fileURLToPath(import.meta.url));
const target = resolve(here, '../public/anderson-myrtle-beach-2026.ics');

const ics = buildCalendar(BASELINE_EVENTS, { name: TRIP.name });

// Cheap sanity checks — a malformed feed fails silently on iOS, which is worse
// than failing loudly here.
const lines = ics.split('\r\n');
const problems = [];
if (!ics.startsWith('BEGIN:VCALENDAR')) problems.push('missing VCALENDAR header');
if (!ics.trimEnd().endsWith('END:VCALENDAR')) problems.push('missing VCALENDAR footer');
for (const line of lines) {
  if (Buffer.byteLength(line, 'utf8') > 75) problems.push(`line exceeds 75 octets: ${line.slice(0, 40)}…`);
}
const begins = lines.filter((l) => l === 'BEGIN:VEVENT').length;
const ends = lines.filter((l) => l === 'END:VEVENT').length;
if (begins !== ends) problems.push(`unbalanced VEVENT blocks: ${begins} begin, ${ends} end`);

if (problems.length) {
  console.error('✗ Calendar validation failed:');
  for (const p of problems) console.error(`  - ${p}`);
  process.exit(1);
}

mkdirSync(dirname(target), { recursive: true });
writeFileSync(target, ics, 'utf8');

const exported = BASELINE_EVENTS.filter((e) => !e.icsExclude).length;
console.log(
  `✓ ${target.split('/').slice(-2).join('/')} — ${exported} events, ${lines.length} lines, ${Buffer.byteLength(ics)} bytes`
);
