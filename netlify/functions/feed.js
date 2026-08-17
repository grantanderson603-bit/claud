// Netlify Function equivalent of /api/feed.ics (see netlify.toml for the
// redirect that maps /api/feed.ics onto this handler).

import { calendarBody, CALENDAR_HEADERS } from '../../api/_calendar.js';

export async function handler(event) {
  if (event.httpMethod !== 'GET' && event.httpMethod !== 'HEAD') {
    return { statusCode: 405, headers: { Allow: 'GET, HEAD' }, body: 'Method Not Allowed' };
  }
  return {
    statusCode: 200,
    headers: CALENDAR_HEADERS,
    body: await calendarBody(),
  };
}
