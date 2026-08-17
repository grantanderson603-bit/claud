// Shared feed logic for both hosting targets (Vercel /api, Netlify Functions).
// Serves the baseline itinerary merged with whatever the family has edited in
// the shared Supabase document, so a subscribed phone always gets live data.

import { buildCalendar } from '../src/lib/ics.js';
import { resolveEvents } from '../src/lib/doc.js';
import { TRIP } from '../src/data/trip.js';

const SUPABASE_URL = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || '').replace(/\/$/, '');
const SUPABASE_KEY = process.env.SUPABASE_ANON_KEY || process.env.VITE_SUPABASE_ANON_KEY || '';
const TRIP_ID = process.env.TRIP_ID || process.env.VITE_TRIP_ID || 'anderson-myrtle-2026';

/** Pull the shared doc, or null when no backend is configured / reachable. */
async function fetchSharedDoc() {
  if (!SUPABASE_URL || !SUPABASE_KEY) return null;
  try {
    const res = await fetch(
      `${SUPABASE_URL}/rest/v1/trip_state?id=eq.${encodeURIComponent(TRIP_ID)}&select=doc`,
      {
        headers: {
          apikey: SUPABASE_KEY,
          Authorization: `Bearer ${SUPABASE_KEY}`,
        },
      }
    );
    if (!res.ok) return null;
    const rows = await res.json();
    return rows[0]?.doc || null;
  } catch {
    return null; // the baseline itinerary is always better than a 500
  }
}

export async function calendarBody() {
  const doc = await fetchSharedDoc();
  const events = resolveEvents(doc || { events: {} });
  return buildCalendar(events, { name: TRIP.name, ttlMinutes: 60 });
}

export const CALENDAR_HEADERS = {
  'Content-Type': 'text/calendar; charset=utf-8',
  'Content-Disposition': 'inline; filename="anderson-myrtle-beach-2026.ics"',
  // Short cache: subscribed clients poll on their own schedule anyway.
  'Cache-Control': 'public, max-age=300, s-maxage=300, stale-while-revalidate=600',
  'Access-Control-Allow-Origin': '*',
};
