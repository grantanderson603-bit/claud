import React, { useEffect, useMemo, useState } from 'react';
import { Card, SectionHeader, Badge, CopyButton, Eyebrow, ExternalLink } from '../components/ui.jsx';
import { useTrip } from '../store/TripStore.jsx';
import { resolveEvents } from '../lib/doc.js';
import { buildCalendar, downloadIcs } from '../lib/ics.js';
import { googleSubscribeUrl } from '../lib/gcal.js';
import { TRIP, TRIP_DAYS, PROPERTY } from '../data/trip.js';
import { describeDate, fmtTime } from '../lib/time.js';

/** Where the live feed lives. Overridable for split front-end/API hosting. */
function feedUrls() {
  const configured = import.meta.env?.VITE_FEED_URL;
  const https = configured || `${window.location.origin}/api/feed.ics`;
  return {
    https,
    webcal: https.replace(/^https?:/, 'webcal:'),
  };
}

export default function Export() {
  const { doc } = useTrip();
  const events = useMemo(() => resolveEvents(doc), [doc]);
  const urls = useMemo(feedUrls, []);
  const exportable = events.filter((e) => !e.icsExclude);

  return (
    <div className="space-y-5">
      {/* Subscribe — the one that keeps updating */}
      <Card className="overflow-hidden border-none bg-navy-800 text-white shadow-lift">
        <div className="p-5">
          <Eyebrow className="!text-foam">Best option · do this once per phone</Eyebrow>
          <h2 className="mt-1 font-display text-[23px] font-semibold leading-tight">
            Subscribe to the live trip calendar
          </h2>
          <p className="mt-2 text-[14.5px] leading-relaxed text-white/85">
            A subscribed calendar keeps updating. When anyone edits the itinerary, every phone that
            subscribed picks up the change — no re-downloading.
          </p>
          <a href={urls.webcal} className="btn-coral mt-4 w-full">
             Subscribe on this iPhone
          </a>
          <div className="mt-2 flex gap-2">
            <CopyButton
              text={urls.webcal}
              label="Copy webcal link"
              className="flex-1 !border-white/25 !bg-white/10 !text-white"
            />
            <CopyButton
              text={urls.https}
              label="Copy https link"
              className="flex-1 !border-white/25 !bg-white/10 !text-white"
            />
          </div>
          <p className="mt-3 text-[12.5px] leading-relaxed text-white/60">
            iOS refreshes subscribed calendars on its own schedule. To force it: Settings →
            Calendar → Accounts → Subscribed Calendars → your calendar → Fetch New Data.
          </p>
        </div>
      </Card>

      {/* One-time download */}
      <section>
        <SectionHeader
          title="Or download a one-time file"
          subtitle="Opens straight into Apple Calendar. Does not update later."
        />
        <Card className="card-pad">
          <button
            className="btn-primary w-full"
            onClick={() =>
              downloadIcs(
                buildCalendar(events, { name: TRIP.name }),
                'anderson-myrtle-beach-2026.ics'
              )
            }
          >
            ⬇︎ Download full trip ({exportable.length} events)
          </button>
          <p className="mt-2 text-[13px] leading-snug text-navy-800/65">
            Every event carries the America/New_York timezone, so the times stay right no matter
            which timezone the phone thinks it is in.
          </p>
          <a
            href="/anderson-myrtle-beach-2026.ics"
            download
            className="btn-ghost mt-3 w-full"
          >
            Baseline itinerary (pre-generated file)
          </a>
        </Card>
      </section>

      {/* Per day */}
      <section>
        <SectionHeader title="Export a single day" />
        <Card>
          <ul className="divide-y divide-sand-200">
            {TRIP_DAYS.map((d) => {
              const dayEvents = events.filter((e) => e.date === d.date && !e.icsExclude);
              const desc = describeDate(d.date);
              return (
                <li key={d.date} className="flex items-center justify-between gap-3 px-4 py-2.5">
                  <div className="min-w-0">
                    <p className="text-[14.5px] font-semibold text-navy-900">{desc.long}</p>
                    <p className="text-[12.5px] text-navy-800/60">
                      {dayEvents.length} event{dayEvents.length === 1 ? '' : 's'}
                      {dayEvents[0] && !dayEvents[0].allDay ? ` · from ${fmtTime(dayEvents[0].start)}` : ''}
                    </p>
                  </div>
                  <button
                    className="chip border-sea-500/30 bg-sea-500/10 text-sea-700"
                    disabled={!dayEvents.length}
                    onClick={() =>
                      downloadIcs(
                        buildCalendar(dayEvents, { name: `${TRIP.shortName} · ${desc.md}` }),
                        `myrtle-${d.date}.ics`
                      )
                    }
                  >
                    .ics
                  </button>
                </li>
              );
            })}
          </ul>
        </Card>
        <p className="mt-2 px-1 text-[13px] text-navy-800/60">
          Individual events have their own “Add to Calendar” button on the Today and Plan screens.
        </p>
      </section>

      {/* Google */}
      <section>
        <SectionHeader title="Google Calendar" subtitle="For whoever is not on Apple Calendar" />
        <Card className="card-pad">
          <ExternalLink href={googleSubscribeUrl(urls.https)}>
            Add the live feed by URL
          </ExternalLink>
          <p className="mt-2 text-[13.5px] leading-relaxed text-navy-800/70">
            Google Calendar → Other calendars → From URL → paste the https link. Google refreshes
            subscribed feeds on its own schedule (often several hours), so it lags Apple.
            Individual events also have a “Google” button that opens a pre-filled event.
          </p>
          <CopyButton text={urls.https} label="Copy feed URL" className="mt-3 w-full" />
        </Card>
      </section>

      <ShareBlock events={events} />

      <Card className="card-pad">
        <SectionHeader title="How each phone subscribes" />
        <ol className="space-y-2.5">
          {[
            'Open this app on the phone (Safari).',
            'Tap “Subscribe on this iPhone” above.',
            'iOS asks to add a subscribed calendar — tap Subscribe, then Done.',
            'The trip appears in Apple Calendar and stays in sync with everyone else.',
          ].map((step, i) => (
            <li key={step} className="flex gap-3 text-[14.5px] leading-relaxed text-navy-800/85">
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-sea-600 text-[12px] font-bold text-white">
                {i + 1}
              </span>
              <span>{step}</span>
            </li>
          ))}
        </ol>
        <p className="mt-3 text-[13px] leading-snug text-navy-800/60">
          Also worth doing: Share → Add to Home Screen, so this dashboard opens like an app.
        </p>
      </Card>
    </div>
  );
}

/* ————— Optional SMS (Twilio) with a copy-message fallback ————— */

function ShareBlock({ events }) {
  const [sms, setSms] = useState({ checked: false, enabled: false });
  const [to, setTo] = useState('');
  const [state, setState] = useState({ status: 'idle', message: '' });

  const message = useMemo(() => buildMessage(events), [events]);

  useEffect(() => {
    let cancelled = false;
    fetch('/api/sms')
      .then((r) => (r.ok ? r.json() : { enabled: false }))
      .then((data) => !cancelled && setSms({ checked: true, enabled: Boolean(data.enabled) }))
      .catch(() => !cancelled && setSms({ checked: true, enabled: false }));
    return () => {
      cancelled = true;
    };
  }, []);

  const send = async () => {
    setState({ status: 'sending', message: '' });
    try {
      const res = await fetch('/api/sms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ to, body: message }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Send failed');
      setState({ status: 'sent', message: `Sent to ${data.to}` });
    } catch (err) {
      setState({ status: 'error', message: err.message });
    }
  };

  return (
    <section>
      <SectionHeader
        title="Send it to the family"
        subtitle="Text a summary with the calendar link"
        action={sms.enabled ? <Badge tone="open">Twilio on</Badge> : <Badge tone="closed">Copy only</Badge>}
      />
      <Card className="card-pad">
        <pre className="whitespace-pre-wrap rounded-xl bg-sand-100 p-3 font-sans text-[13.5px] leading-relaxed text-navy-800">
          {message}
        </pre>

        {sms.enabled ? (
          <>
            <label className="label mt-3" htmlFor="sms-to">
              Send to
            </label>
            <input
              id="sms-to"
              className="field"
              type="tel"
              inputMode="tel"
              placeholder="+18435551234"
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
            <button
              className="btn-primary mt-2 w-full"
              disabled={!to.trim() || state.status === 'sending'}
              onClick={send}
            >
              {state.status === 'sending' ? 'Sending…' : 'Send text'}
            </button>
            {state.message && (
              <p
                className={`mt-2 text-[13px] font-semibold ${
                  state.status === 'error' ? 'text-coral-600' : 'text-sea-700'
                }`}
              >
                {state.message}
              </p>
            )}
          </>
        ) : (
          <>
            <div className="mt-3 flex gap-2">
              <CopyButton text={message} label="Copy message" className="flex-1" />
              <a
                href={`sms:&body=${encodeURIComponent(message)}`}
                className="btn-primary flex-1"
              >
                Open Messages
              </a>
            </div>
            <p className="mt-2 text-[12.5px] leading-snug text-navy-800/60">
              Automated texting is off because no Twilio credentials are configured on the server.
              “Open Messages” hands the text to your own iPhone — you pick the recipients and press
              send. See the README to enable Twilio.
            </p>
          </>
        )}
      </Card>
    </section>
  );
}

function buildMessage(events) {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const next = events.filter((e) => !e.icsExclude).slice(0, 3);
  const lines = [
    `${TRIP.name}`,
    `${PROPERTY.name} · Aug 17–23`,
    '',
    'Trip dashboard + shared calendar:',
    origin,
    '',
    'First up:',
    ...next.map((e) => {
      const d = describeDate(e.date);
      const when = e.allDay || e.timeTBD ? 'time TBD' : fmtTime(e.start);
      return `· ${d.short} ${d.md}, ${when} — ${e.title}`;
    }),
    '',
    '⚠️ Wed Aug 19: mandatory pest control 8am–4pm, DND not honored.',
  ];
  return lines.join('\n');
}
