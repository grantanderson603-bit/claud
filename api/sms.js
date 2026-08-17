// Optional Twilio SMS. Entirely gated behind env vars:
//
//   TWILIO_ACCOUNT_SID
//   TWILIO_AUTH_TOKEN
//   TWILIO_FROM_NUMBER      (an SMS-capable Twilio number, E.164)
//   SMS_ALLOWED_NUMBERS     (optional comma-separated E.164 allowlist)
//
// With any of the first three missing, GET reports {enabled:false} and the app
// falls back to a copy-the-message button. Nothing is faked either way.

const SID = process.env.TWILIO_ACCOUNT_SID || '';
const TOKEN = process.env.TWILIO_AUTH_TOKEN || '';
const FROM = process.env.TWILIO_FROM_NUMBER || '';
const ALLOWED = (process.env.SMS_ALLOWED_NUMBERS || '')
  .split(',')
  .map((n) => n.trim())
  .filter(Boolean);

const ENABLED = Boolean(SID && TOKEN && FROM);
const MAX_BODY = 1200;

export default async function handler(req, res) {
  if (req.method === 'GET') {
    res.status(200).json({
      enabled: ENABLED,
      allowlist: ALLOWED.length > 0,
      from: ENABLED ? maskNumber(FROM) : null,
    });
    return;
  }

  if (req.method !== 'POST') {
    res.setHeader('Allow', 'GET, POST');
    res.status(405).json({ error: 'Method Not Allowed' });
    return;
  }

  if (!ENABLED) {
    res.status(503).json({
      error: 'SMS is not configured on this deployment. Copy the message and send it yourself.',
    });
    return;
  }

  const { to, body } = typeof req.body === 'string' ? safeParse(req.body) : req.body || {};

  if (!isE164(to)) {
    res.status(400).json({ error: 'Recipient must be in E.164 format, e.g. +18435551234.' });
    return;
  }
  if (ALLOWED.length && !ALLOWED.includes(to)) {
    res.status(403).json({ error: 'That number is not on the allowlist for this deployment.' });
    return;
  }
  if (!body || !body.trim()) {
    res.status(400).json({ error: 'Message body is required.' });
    return;
  }

  const params = new URLSearchParams({
    To: to,
    From: FROM,
    Body: body.slice(0, MAX_BODY),
  });

  const twilio = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${SID}/Messages.json`, {
    method: 'POST',
    headers: {
      Authorization: `Basic ${Buffer.from(`${SID}:${TOKEN}`).toString('base64')}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: params.toString(),
  });

  const data = await twilio.json().catch(() => ({}));

  if (!twilio.ok) {
    res.status(twilio.status).json({ error: data.message || 'Twilio rejected the message.' });
    return;
  }

  res.status(200).json({ sent: true, sid: data.sid, to: maskNumber(to) });
}

function isE164(value) {
  return typeof value === 'string' && /^\+[1-9]\d{7,14}$/.test(value.trim());
}

function maskNumber(value) {
  return value.replace(/^(\+\d{1,3})(\d+)(\d{4})$/, (_, a, b, c) => `${a}${'•'.repeat(b.length)}${c}`);
}

function safeParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}
