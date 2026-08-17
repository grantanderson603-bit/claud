// Vercel serverless function — the live calendar feed.
// Reachable at /api/feed.ics via the rewrite in vercel.json, so iOS sees a URL
// that ends in .ics (some clients care).

import { calendarBody, CALENDAR_HEADERS } from './_calendar.js';

export default async function handler(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.setHeader('Allow', 'GET, HEAD');
    res.status(405).end('Method Not Allowed');
    return;
  }

  const body = await calendarBody();
  for (const [key, value] of Object.entries(CALENDAR_HEADERS)) res.setHeader(key, value);
  res.status(200).send(req.method === 'HEAD' ? '' : body);
}
