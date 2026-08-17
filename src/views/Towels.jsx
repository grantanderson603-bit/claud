import React from 'react';
import { Card, SectionHeader, Badge, Avatar, EmptyState } from '../components/ui.jsx';
import { useTrip, useNow } from '../store/TripStore.jsx';
import { POOL_TOWELS } from '../data/resort.js';
import { towelExposure } from '../lib/doc.js';
import { fmtCountdown, etToInstant } from '../lib/time.js';
import { TRIP } from '../data/trip.js';

export default function Towels() {
  const { doc, actions } = useTrip();
  const now = useNow(30000);
  const { out, returned, exposure, towels } = towelExposure(doc, POOL_TOWELS.holdAmount);

  const checkoutMs = etToInstant(TRIP.checkout.date, TRIP.checkout.time).getTime() - now.getTime();

  return (
    <div className="space-y-5">
      <Card
        className={`card-pad ${out ? 'border-coral-500/40 bg-coral-500/8' : 'border-sea-500/40 bg-sea-500/8'}`}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="eyebrow">Currently at risk</p>
            <p className="mt-1 font-display text-[44px] font-semibold leading-none tabular-nums text-navy-900">
              ${exposure}
            </p>
            <p className="mt-1.5 text-[14px] text-navy-800/75">
              {out} towel{out === 1 ? '' : 's'} out · ${POOL_TOWELS.holdAmount} hold each
            </p>
          </div>
          <Badge tone={out ? 'alert' : 'open'}>{out ? 'Open holds' : 'All clear'}</Badge>
        </div>

        {checkoutMs > 0 && (
          <p className="mt-3 text-[13px] font-semibold text-navy-800/70">
            Everything must be returned and settled before checkout —{' '}
            {fmtCountdown(checkoutMs, { compact: true })} away.
          </p>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2">
          <button className="btn-primary" onClick={() => actions.checkOutTowel(null)}>
            + Took a towel
          </button>
          <button className="btn-ghost" onClick={() => actions.returnAllTowels()} disabled={!out}>
            Returned all
          </button>
        </div>

        <div className="mt-3">
          <p className="eyebrow mb-2">Log for a specific person</p>
          <div className="flex flex-wrap gap-2">
            {doc.members.map((m) => (
              <button
                key={m.id}
                className="chip border-sand-300 bg-white text-navy-800"
                onClick={() => actions.checkOutTowel(m.id)}
              >
                <Avatar member={m} size="sm" /> +1
              </button>
            ))}
          </div>
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3">
        <Card className="card-pad">
          <p className="eyebrow">Out now</p>
          <p className="mt-1 font-display text-[26px] font-semibold text-navy-900">{out}</p>
        </Card>
        <Card className="card-pad">
          <p className="eyebrow">Returned</p>
          <p className="mt-1 font-display text-[26px] font-semibold text-navy-900">{returned}</p>
        </Card>
      </div>

      <section>
        <SectionHeader title="Towel log" subtitle="Shared — anyone can mark one returned" />
        {towels.length === 0 ? (
          <EmptyState icon="🏖️" title="No towels checked out">
            Tap “+ Took a towel” at the dispenser by the outdoor hot tub.
          </EmptyState>
        ) : (
          <Card>
            <ul className="divide-y divide-sand-200">
              {towels.map((t) => {
                const member = doc.members.find((m) => m.id === t.memberId);
                return (
                  <li key={t.id} className="flex items-center gap-3 px-4 py-3">
                    <span className="text-[20px]" aria-hidden>
                      {t.returnedAt ? '✅' : '🏖️'}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[14.5px] font-semibold text-navy-900">
                        {member ? member.name : 'Unassigned'}
                        {t.returnedAt ? '' : ` · $${POOL_TOWELS.holdAmount} hold`}
                      </p>
                      <p className="text-[12.5px] text-navy-800/60">
                        Out {formatStamp(t.outAt)}
                        {t.returnedAt ? ` · returned ${formatStamp(t.returnedAt)}` : ''}
                      </p>
                    </div>
                    {t.returnedAt ? (
                      <button
                        className="chip border-sand-300 bg-white text-navy-800/70"
                        onClick={() => actions.removeTowel(t.id)}
                      >
                        Clear
                      </button>
                    ) : (
                      <button
                        className="chip border-sea-600 bg-sea-600 text-white"
                        onClick={() => actions.returnTowel(t.id)}
                      >
                        Returned
                      </button>
                    )}
                  </li>
                );
              })}
            </ul>
          </Card>
        )}
      </section>

      <Card className="card-pad">
        <SectionHeader title="How the charge works" />
        <ul className="space-y-1.5">
          {POOL_TOWELS.points.map((p) => (
            <li key={p} className="flex gap-2 text-[14px] leading-relaxed text-navy-800/80">
              <span className="text-dune-500">•</span>
              <span>{p}</span>
            </li>
          ))}
        </ul>
        <p className="mt-3 rounded-xl bg-dune-400/15 px-3 py-2 text-[13px] leading-snug text-navy-800">
          This counter is your own tally — it does not read the resort's system. Check the folio at
          the front desk before checkout to confirm the holds actually dropped.
        </p>
      </Card>
    </div>
  );
}

function formatStamp(iso) {
  if (!iso) return '';
  return new Date(iso).toLocaleString('en-US', {
    timeZone: 'America/New_York',
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
  });
}
