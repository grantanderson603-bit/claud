import React from 'react';
import { Card, SectionHeader, Badge, PhoneLink, Eyebrow } from '../components/ui.jsx';
import { useNow, useTrip } from '../store/TripStore.jsx';
import { GOLF_CART_ACTION, GOLF_CART_RULES, GOLF_CART_RENTALS, GOLF_CART_WARNING } from '../data/golf.js';
import { cartWindow, isCartLegalNow } from '../lib/sun.js';
import { todayET, fmtCountdown, describeDate } from '../lib/time.js';
import { TRIP_DAYS } from '../data/trip.js';
import { listOf } from '../lib/doc.js';

export default function GolfCart() {
  const now = useNow(1000);
  const { doc, actions } = useTrip();
  const today = todayET(now);
  const status = isCartLegalNow(now, today);
  const w = status.window || cartWindow(today);

  const deskTask = listOf(doc, 'tasks').find((t) => t.id === 't-golf-desk');

  return (
    <div className="space-y-5">
      {/* Action item first — this is the thing people skip */}
      <Card className="border-l-4 border-l-coral-500 card-pad">
        <Badge tone="alert">Do this first</Badge>
        <h2 className="mt-2 font-display text-[21px] font-semibold leading-tight text-navy-900">
          {GOLF_CART_ACTION.title}
        </h2>
        <p className="mt-1.5 text-[14.5px] leading-relaxed text-navy-800/80">
          {GOLF_CART_ACTION.why}
        </p>
        <PhoneLink
          tel={GOLF_CART_ACTION.tel}
          number={GOLF_CART_ACTION.phone}
          label={`Call front desk · ${GOLF_CART_ACTION.phone}`}
          block
          className="mt-3"
        />
        {deskTask && (
          <button
            className={`btn-ghost mt-2 w-full ${deskTask.done ? 'text-sea-700' : ''}`}
            onClick={() => actions.toggleTask(deskTask.id)}
          >
            {deskTask.done ? '✓ Confirmed with the front desk' : 'Mark as confirmed'}
          </button>
        )}
      </Card>

      {/* Live legality */}
      <Card className={`card-pad ${status.legal ? 'border-sea-500/40 bg-sea-500/8' : 'border-navy-900/15'}`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <Eyebrow>Right now</Eyebrow>
            <p className="mt-1 font-display text-[24px] font-semibold leading-tight text-navy-900">
              {status.legal ? 'Legal to drive' : 'Not legal to drive'}
            </p>
          </div>
          <Badge tone={status.legal ? 'open' : 'closed'}>{status.legal ? 'Daylight' : 'Dark'}</Badge>
        </div>
        {w && (
          <>
            <p className="mt-2 text-[14.5px] leading-relaxed text-navy-800/80">
              Today’s legal window is <strong>{w.startText} – {w.endText}</strong> (half an hour
              before sunrise {w.sunriseText} to half an hour after sunset {w.sunsetText}).
            </p>
            <p className="mt-2 text-[13px] font-semibold text-sea-700">
              {status.legal
                ? `Window closes in ${fmtCountdown(status.msUntilClose, { compact: true })}`
                : status.msUntilOpen > 0
                  ? `Opens in ${fmtCountdown(status.msUntilOpen, { compact: true })}`
                  : 'Closed for the night — next window opens before sunrise tomorrow'}
            </p>
          </>
        )}
      </Card>

      {/* Rules */}
      <section>
        <SectionHeader title="The rules" subtitle="South Carolina + Horry County, in plain terms" />
        <div className="space-y-3">
          {GOLF_CART_RULES.map((r) => (
            <Card key={r.id} className="card-pad">
              <div className="flex items-start gap-3">
                <span
                  className={`mt-1 h-2.5 w-2.5 shrink-0 rounded-full ${
                    r.severity === 'high' ? 'bg-coral-500' : 'bg-dune-500'
                  }`}
                />
                <div>
                  <h3 className="text-[15.5px] font-semibold leading-snug text-navy-900">{r.rule}</h3>
                  <p className="mt-1 text-[14px] leading-relaxed text-navy-800/75">{r.detail}</p>
                </div>
              </div>
            </Card>
          ))}
        </div>
      </section>

      {/* Week at a glance */}
      <section>
        <SectionHeader title="Legal windows this week" subtitle="Computed from real sunrise/sunset" />
        <Card>
          <ul className="divide-y divide-sand-200">
            {TRIP_DAYS.map((d) => {
              const win = cartWindow(d.date);
              const isToday = d.date === today;
              return (
                <li key={d.date} className="flex items-center justify-between px-4 py-2.5">
                  <span className={`text-[14.5px] ${isToday ? 'font-bold text-navy-900' : 'text-navy-800/80'}`}>
                    {describeDate(d.date).short} {d.date.slice(5).replace('-', '/')}
                    {isToday && <span className="ml-2 text-[11px] font-bold text-coral-500">TODAY</span>}
                  </span>
                  <span className="font-mono text-[13.5px] tabular-nums text-navy-900">
                    {win ? `${win.startText} – ${win.endText}` : '—'}
                  </span>
                </li>
              );
            })}
          </ul>
        </Card>
      </section>

      {/* Rentals */}
      <section>
        <SectionHeader title="Rental companies" subtitle="Tap to call" />
        <div className="space-y-3">
          {GOLF_CART_RENTALS.map((r) => (
            <Card key={r.id} className="card-pad">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="text-[16px] font-semibold text-navy-900">{r.name}</h3>
                  <p className="mt-0.5 text-[13px] text-navy-800/70">{r.perk}</p>
                </div>
                <a href={`tel:${r.tel}`} className="btn-primary shrink-0">
                  Call
                </a>
              </div>
              <p className="mt-2 font-mono text-[13px] text-navy-800/60">{r.phone}</p>
            </Card>
          ))}
        </div>
      </section>

      <Card className="card-pad border-l-4 border-l-dune-500">
        <p className="text-[14.5px] font-medium leading-relaxed text-navy-900">⏰ {GOLF_CART_WARNING}</p>
      </Card>

      <p className="px-1 pb-2 text-[12px] leading-relaxed text-navy-800/50">
        Rules summarized from South Carolina golf cart law as it applies along the Grand Strand.
        Local enforcement and property policy are the final word — confirm with the rental company
        and the front desk.
      </p>
    </div>
  );
}
