import React, { useMemo, useState } from 'react';
import { Card, Badge, SectionHeader, PhoneLink, MapLink, EmptyState, Eyebrow } from '../components/ui.jsx';
import { EventCard } from '../components/EventCard.jsx';
import { EventEditor } from '../components/EventEditor.jsx';
import { useTrip, useNow } from '../store/TripStore.jsx';
import { TRIP, TRIP_DAYS, PROPERTY } from '../data/trip.js';
import { VENUES, PEST_CONTROL, POOL_TOWELS, WIFI } from '../data/resort.js';
import { eventsOnDate, towelExposure } from '../lib/doc.js';
import { venueStatus } from '../lib/hours.js';
import { cartWindow } from '../lib/sun.js';
import { recommendationFor } from '../lib/recommend.js';
import {
  todayET,
  etToInstant,
  clockET,
  describeDate,
  daysBetween,
  fmtCountdown,
  breakdown,
} from '../lib/time.js';

export default function Today() {
  const { doc, actions } = useTrip();
  const now = useNow(1000);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState(null);

  const today = todayET(now);
  const dayIndex = daysBetween(TRIP.startDate, today); // 0 = arrival day
  const phase = dayIndex < 0 ? 'before' : dayIndex > 6 ? 'after' : 'during';
  const focusDate = phase === 'during' ? today : phase === 'before' ? TRIP.startDate : TRIP.endDate;

  const checkoutAt = useMemo(() => etToInstant(TRIP.checkout.date, TRIP.checkout.time), []);
  const arrivalAt = useMemo(() => etToInstant(TRIP.startDate, '16:00'), []);

  const events = eventsOnDate(doc, focusDate);
  const towels = towelExposure(doc, POOL_TOWELS.holdAmount);
  const rec = recommendationFor(focusDate);
  const day = describeDate(focusDate);
  const cart = cartWindow(focusDate);

  const pest = usePestControl(now);
  const clock = useMemo(() => {
    const [hms, suffix] = clockET(now).split(' ');
    const [h, m, s] = hms.split(':');
    return { hhmm: `${h}:${m}`, ss: s, suffix };
  }, [now]);

  const openVenues = VENUES.map((v) => ({ venue: v, status: venueStatus(v, now) }));
  const openCount = openVenues.filter((v) => v.status.open).length;

  return (
    <div className="space-y-5">
      {/* ——— Hero ——— */}
      <Card className="overflow-hidden border-none bg-navy-800 text-white shadow-lift">
        <div className="relative p-5">
          <div
            className="pointer-events-none absolute inset-0 opacity-70"
            style={{
              background:
                'radial-gradient(420px 220px at 85% -40%, rgba(127,209,193,0.45), transparent 65%), radial-gradient(380px 200px at 0% 120%, rgba(228,87,46,0.35), transparent 70%)',
            }}
          />
          <div className="relative">
            <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-foam">
              {phase === 'during'
                ? `Day ${dayIndex + 1} of 7 · ${day.weekday}`
                : phase === 'before'
                  ? 'Before the trip'
                  : 'Trip complete'}
            </p>
            <div className="mt-1 flex items-baseline gap-1.5">
              <span className="font-display text-[40px] font-semibold leading-none tabular-nums">
                {clock.hhmm}
              </span>
              <span className="text-[16px] font-bold leading-none text-white/75">{clock.suffix}</span>
              <span className="text-[12px] font-semibold leading-none text-white/45 tabular-nums">
                :{clock.ss} ET
              </span>
            </div>
            <p className="mt-1 text-[14px] font-medium text-white/75">{day.long}, 2026</p>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <Stat
                label={phase === 'before' ? 'Until arrival' : 'Until checkout'}
                value={fmtCountdown(
                  (phase === 'before' ? arrivalAt : checkoutAt).getTime() - now.getTime(),
                  { compact: true }
                )}
                sub={phase === 'before' ? 'Mon 4:00 PM' : 'Sun 11:00 AM'}
              />
              <Stat
                label="Open on property"
                value={`${openCount}/${VENUES.length}`}
                sub={openCount ? 'venues right now' : 'all closed right now'}
              />
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-3 text-[13px]">
              <MapLink query={PROPERTY.address} className="!text-foam">
                {PROPERTY.name}
              </MapLink>
              <a href="tel:+18434496406" className="tap font-semibold text-foam underline underline-offset-4">
                📞 Front desk
              </a>
            </div>
          </div>
        </div>
      </Card>

      {/* ——— Critical alert ——— */}
      {pest.show && (
        <Card
          className={`border-l-4 ${pest.active ? 'border-l-coral-600 bg-coral-500/12' : 'border-l-coral-500'} card-pad`}
        >
          <div className="flex items-start gap-3">
            <span className="text-2xl leading-none" aria-hidden>
              ⚠️
            </span>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <Badge tone="alert">{pest.active ? 'Happening now' : 'Mandatory'}</Badge>
                <span className="text-[12px] font-bold uppercase tracking-wide text-coral-600">
                  {pest.active
                    ? `Ends in ${fmtCountdown(pest.msToEnd, { compact: true })}`
                    : `In ${fmtCountdown(pest.msToStart, { compact: true })}`}
                </span>
              </div>
              <h3 className="mt-1.5 text-[17px] font-semibold leading-snug text-navy-900">
                Pest control · Wed Aug 19, 8 AM–4 PM · floors {PEST_CONTROL.floors}
              </h3>
              <p className="mt-1 text-[14px] leading-relaxed text-navy-800/80">
                Mandatory for all units. <strong>“Do Not Disturb” will not be honored.</strong> Be
                out of the room or expect a knock. Signed {PEST_CONTROL.signedBy}.
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <a href="#/resort" className="chip border-coral-500/30 bg-white text-coral-600">
                  Full notice
                </a>
                <PhoneLink tel="+18434496406" number="843-449-6406" label="Call front desk" className="chip border-sand-300 bg-white !text-navy-800 !no-underline" />
              </div>
            </div>
          </div>
        </Card>
      )}

      {/* ——— Open now ——— */}
      <section>
        <SectionHeader
          title="Open right now"
          subtitle="Live from the posted resort hours"
          action={
            <a href="#/resort" className="chip border-sand-300 bg-white text-navy-800">
              All info
            </a>
          }
        />
        <Card>
          <ul className="divide-y divide-sand-200">
            {openVenues.map(({ venue, status }) => (
              <li key={venue.id} className="flex items-center justify-between gap-3 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-[15px] font-semibold leading-snug text-navy-900">{venue.name}</p>
                  <p className="mt-0.5 text-[12.5px] text-navy-800/60">{status.detail}</p>
                </div>

                <Badge
                  tone={
                    status.state === 'open'
                      ? 'open'
                      : status.state === 'closing-soon'
                        ? 'soon'
                        : 'closed'
                  }
                >
                  {status.label}
                </Badge>
              </li>
            ))}
          </ul>
        </Card>
      </section>

      {/* ——— Today's schedule ——— */}
      <section>
        <SectionHeader
          title={phase === 'during' ? "Today's schedule" : `Schedule · ${day.md}`}
          subtitle={
            phase === 'before'
              ? `Trip starts in ${Math.abs(dayIndex)} day${Math.abs(dayIndex) === 1 ? '' : 's'}`
              : undefined
          }
          action={
            <button
              className="chip border-sea-600 bg-sea-600 text-white"
              onClick={() => {
                setEditing(null);
                setEditorOpen(true);
              }}
            >
              + Add
            </button>
          }
        />
        <div className="space-y-3">
          {events.length === 0 ? (
            <EmptyState icon="🌤️" title="Nothing scheduled today">
              Wide open. Add a plan and everyone sees it.
            </EmptyState>
          ) : (
            events.map((event) => (
              <EventCard
                key={event.id}
                event={event}
                members={doc.members}
                onEdit={(e) => {
                  setEditing(e);
                  setEditorOpen(true);
                }}
              />
            ))
          )}
        </div>
      </section>

      {/* ——— Tonight ——— */}
      <section>
        <SectionHeader title="Tonight's recommendation" />
        <Card className="card-pad">
          <Badge tone="gold">{rec.tag}</Badge>
          <h3 className="mt-2 font-display text-[20px] font-semibold leading-snug text-navy-900">
            {rec.title}
          </h3>
          <p className="mt-1.5 text-[14.5px] leading-relaxed text-navy-800/80">{rec.why}</p>
          <a href={rec.action.href} className="btn-primary mt-3 w-full">
            {rec.action.label}
          </a>
        </Card>
      </section>

      {/* ——— Quick tiles ——— */}
      <section>
        <SectionHeader title="Quick" subtitle="The things you will actually need" />
        <div className="grid grid-cols-2 gap-3">
          <Tile
            href="#/towels"
            eyebrow="Pool towels"
            value={towels.out ? `$${towels.exposure}` : 'Clear'}
            sub={towels.out ? `${towels.out} towel${towels.out === 1 ? '' : 's'} out · $15 each` : 'Nothing checked out'}
            tone={towels.out ? 'alert' : 'ok'}
          />
          <Tile
            href="#/golf"
            eyebrow="Golf cart legal"
            value={cart ? `${cart.startText}` : '—'}
            sub={cart ? `until ${cart.endText} today` : 'Daylight only'}
          />
          <Tile
            href="#/spa"
            eyebrow="Spa"
            value="843-808-1008"
            sub="24-hr cancellation policy"
          />
          <Tile
            href="#/resort#wifi"
            eyebrow="Wi-Fi"
            value="Free"
            sub={WIFI.network}
          />
        </div>
      </section>

      <EventEditor
        open={editorOpen}
        event={editing}
        defaultDate={TRIP_DAYS.some((d) => d.date === focusDate) ? focusDate : TRIP.startDate}
        members={doc.members}
        onClose={() => setEditorOpen(false)}
        onSave={(e) => actions.saveEvent(e)}
        onDelete={(e) => actions.deleteEvent(e.id)}
      />
    </div>
  );
}

function Stat({ label, value, sub }) {
  return (
    <div className="rounded-xl bg-white/10 px-3 py-2.5 ring-1 ring-white/15">
      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-white/60">{label}</p>
      <p className="mt-0.5 font-display text-[22px] font-semibold leading-none tabular-nums">
        {value}
      </p>
      <p className="mt-1 text-[11.5px] text-white/60">{sub}</p>
    </div>
  );
}

function Tile({ href, eyebrow, value, sub, tone }) {
  return (
    <a
      href={href}
      className={`card tap block p-4 ${tone === 'alert' ? 'border-coral-500/40 bg-coral-500/8' : ''}`}
    >
      <Eyebrow className={tone === 'alert' ? '!text-coral-600' : ''}>{eyebrow}</Eyebrow>
      <p className="mt-1.5 font-display text-[19px] font-semibold leading-tight text-navy-900">
        {value}
      </p>
      <p className="mt-1 text-[12.5px] leading-snug text-navy-800/65">{sub}</p>
    </a>
  );
}

/** Countdown state for the mandatory pest control window. */
function usePestControl(now) {
  return useMemo(() => {
    const start = etToInstant(PEST_CONTROL.date, PEST_CONTROL.start);
    const end = etToInstant(PEST_CONTROL.date, PEST_CONTROL.end);
    const msToStart = start.getTime() - now.getTime();
    const msToEnd = end.getTime() - now.getTime();
    const active = msToStart <= 0 && msToEnd > 0;
    const b = breakdown(msToStart);
    return {
      // Surfaced from the moment the app is opened until the window closes.
      show: msToEnd > 0,
      active,
      msToStart,
      msToEnd,
      urgent: active || b.totalHours < 24,
    };
  }, [now]);
}
