// Netlify Function wrapper around the same Twilio handler contract used on
// Vercel. Disabled unless TWILIO_* env vars are set.

const SID = process.env.TWILIO_ACCOUNT_SID || '';
const TOKEN = process.env.TWILIO_AUTH_TOKEN || '';
const FROM = process.env.TWILIO_FROM_NUMBER || '';
const ALLOWED = (process.env.SMS_ALLOWED_NUMBERS || '')
  .split(',')
  .map((n) => n.trim())
  .filter(Boolean);

const ENABLED = Boolean(SID && TOKEN && FROM);
const JSON_HEADERS = { 'Content-Type': 'application/json' };

export async function handler(event) {
  if (event.httpMethod === 'GET') {
    return json(200, { enabled: ENABLED, allowlist: ALLOWED.length > 0 });
  }
  if (event.httpMethod !== 'POST') {
    return json(405, { error: 'Method Not Allowed' });
  }
  if (!ENABLED) {
    return json(503, {
      error: 'SMS is not configured on this deployment. Copy the message and send it yourself.',
    });
  }

  let payload = {};
  try {
    payload = JSON.parse(event.body || '{}');
  } catch {
    return json(400, { error: 'Invalid JSON body.' });
  }

  const { to, body } = payload;
  if (!/^\+[1-9]\d{7,14}$/.test(String(to || '').trim())) {
    return json(400, { error: 'Recipient must be in E.164 format, e.g. +18435551234.' });
  }
  if (ALLOWED.length && !ALLOWED.includes(to)) {
    return json(403, { error: 'That number is not on the allowlist for this deployment.' });
  }
  if (!body || !body.trim()) {
    return json(400, { error: 'Message body is required.' });
  }

  const res = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${SID}:${TOKEN}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams({ To: to, From: FROM, Body: body.slice(0, 1200) }).toString(),
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) return json(res.status, { error: data.message || 'Twilio rejected the message.' });
  return json(200, { sent: true, sid: data.sid, to });
}

function json(statusCode, payload) {
  return { statusCode, headers: JSON_HEADERS, body: JSON.stringify(payload) };
}
