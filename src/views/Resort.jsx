import React, { useMemo, useState } from 'react';
import { Card, SectionHeader, Badge, PhoneLink, MapLink, ExternalLink, ChipRow, CopyButton, Eyebrow } from '../components/ui.jsx';
import { useTrip, useNow } from '../store/TripStore.jsx';
import { PROPERTY, TRIP } from '../data/trip.js';
import {
  VENUES,
  MENU_NOTE,
  RESORT_EVENTS,
  RESORT_EVENTS_NOTE,
  LIVE_MUSIC,
  PEST_CONTROL,
  HOUSEKEEPING,
  POOL_TOWELS,
  WIFI,
  SMOKING,
  VENDING,
  CHECKOUT,
  AMENITIES,
} from '../data/resort.js';
import { venueStatus } from '../lib/hours.js';
import { towelExposure } from '../lib/doc.js';
import { fmtTime } from '../lib/time.js';

const JUMP = [
  { id: 'dining', label: 'Dining' },
  { id: 'events', label: 'Events' },
  { id: 'music', label: 'Music' },
  { id: 'pest', label: 'Pest control' },
  { id: 'towels', label: 'Towels' },
  { id: 'housekeeping', label: 'Housekeeping' },
  { id: 'wifi', label: 'Wi-Fi' },
  { id: 'vending', label: 'Vending & ice' },
  { id: 'smoking', label: 'Smoking' },
  { id: 'checkout', label: 'Checkout' },
  { id: 'amenities', label: 'Amenities' },
];

export default function Resort() {
  const { doc } = useTrip();
  const now = useNow(30000);
  const [query, setQuery] = useState('');
  const towels = towelExposure(doc, POOL_TOWELS.holdAmount);

  const index = useMemo(() => buildIndex(), []);
  const q = query.trim().toLowerCase();
  const hits = q
    ? index.filter((entry) => entry.haystack.includes(q))
    : null;

  return (
    <div className="space-y-5">
      <Card className="card-pad">
        <Eyebrow>Island Vista Resort</Eyebrow>
        <h2 className="mt-1 font-display text-[22px] font-semibold leading-tight text-navy-900">
          Everything, offline
        </h2>
        <p className="mt-1 text-[13.5px] text-navy-800/70">
          This whole screen works with no signal — it ships inside the app.
        </p>
        <div className="mt-3 space-y-1.5 text-[14px]">
          <MapLink query={PROPERTY.address}>{PROPERTY.address}</MapLink>
          <div className="flex flex-wrap gap-x-4 gap-y-1.5">
            {PROPERTY.phones.map((p) => (
              <PhoneLink key={p.label} tel={p.tel} number={p.number} label={`${p.label}: ${p.number}`} />
            ))}
          </div>
          <ExternalLink href={PROPERTY.website}>islandvista.com</ExternalLink>
        </div>
      </Card>

      <div>
        <input
          className="field"
          type="search"
          inputMode="search"
          placeholder="Search resort info — towels, ice, checkout…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>

      {!q && (
        <>
          <ChipRow>
            {JUMP.map((j) => (
              <a key={j.id} href={`#/resort`} onClick={(e) => { e.preventDefault(); document.getElementById(j.id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }); }} className="chip border-sand-300 bg-white text-navy-800">
                {j.label}
              </a>
            ))}
          </ChipRow>

          <div className="grid grid-cols-3 gap-3">
            <QuickLink href="#/spa" icon="💆" label="Spa menu" />
            <QuickLink href="#/towels" icon="🏖️" label={towels.out ? `Towels $${towels.exposure}` : 'Towel count'} alert={towels.out > 0} />
            <QuickLink href="#/golf" icon="🛺" label="Golf cart" />
          </div>
        </>
      )}

      {q ? (
        <SearchResults hits={hits} query={query} />
      ) : (
        <>
          {/* Dining */}
          <section id="dining">
            <SectionHeader title="Dining & hours" subtitle="Status updates live" />
            <div className="space-y-3">
              {VENUES.map((venue) => {
                const status = venueStatus(venue, now);
                return (
                  <Card key={venue.id} className="card-pad">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-[16px] font-semibold leading-snug text-navy-900">
                          {venue.name}
                        </h3>
                        <p className="mt-0.5 text-[13px] font-medium text-navy-800/70">
                          {venue.hoursText}
                        </p>
                      </div>
                      <Badge
                        tone={status.state === 'open' ? 'open' : status.state === 'closing-soon' ? 'soon' : 'closed'}
                      >
                        {status.label}
                      </Badge>
                    </div>
                    <p className="mt-2 text-[13.5px] leading-snug text-navy-800/70">{venue.blurb}</p>
                    <p className="mt-1 text-[12.5px] font-medium text-sea-700">{status.detail}</p>
                    {venue.warn && (
                      <p className="mt-2 rounded-xl bg-coral-500/10 px-3 py-2 text-[13px] font-medium leading-snug text-coral-600">
                        {venue.warn}
                      </p>
                    )}
                  </Card>
                );
              })}
              <p className="px-1 text-[13px] leading-snug text-navy-800/60">{MENU_NOTE}</p>
            </div>
          </section>

          {/* Resort events */}
          <section id="events">
            <SectionHeader title="Resort events" subtitle={RESORT_EVENTS_NOTE} />
            <div className="space-y-3">
              {RESORT_EVENTS.map((e) => (
                <Card key={e.id} className="card-pad">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-[16px] font-semibold leading-snug text-navy-900">{e.name}</h3>
                      <p className="mt-0.5 text-[13.5px] text-navy-800/70">
                        {e.when} · {e.location}
                      </p>
                    </div>
                    <Badge tone={e.status === 'during-trip' ? 'open' : e.status === 'conflict' ? 'alert' : 'closed'}>
                      {e.status === 'during-trip' ? 'Aug 21' : e.status === 'conflict' ? 'Conflict' : 'Missed'}
                    </Badge>
                  </div>
                  {e.conflict && (
                    <p className="mt-2 rounded-xl bg-coral-500/10 px-3 py-2 text-[13px] font-medium leading-snug text-coral-600">
                      {e.conflict}
                    </p>
                  )}
                </Card>
              ))}
            </div>
          </section>

          {/* Live music */}
          <section id="music">
            <SectionHeader title="Live music on property" />
            <Card>
              <ul className="divide-y divide-sand-200">
                {LIVE_MUSIC.map((m) => (
                  <li key={m.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="text-[15.5px] font-semibold text-navy-900">
                          🎸 {m.artist}
                        </p>
                        <p className="mt-0.5 text-[13px] text-navy-800/70">
                          {m.instrument} · {m.where} · {m.when}
                        </p>
                      </div>
                      {m.timeTBD && <Badge tone="soon">Time TBD</Badge>}
                    </div>
                    <p className="mt-1 text-[12.5px] text-sea-700">
                      During your stay: {m.tripDates.map((d) => d.slice(5).replace('-', '/')).join(', ')}
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          </section>

          {/* Pest control */}
          <section id="pest">
            <SectionHeader title="Pest control notice" />
            <Card className="border-l-4 border-l-coral-500 card-pad">
              <Badge tone="alert">Mandatory · Wed Aug 19</Badge>
              <h3 className="mt-2 text-[17px] font-semibold leading-snug text-navy-900">
                {fmtTime(PEST_CONTROL.start)}–{fmtTime(PEST_CONTROL.end)} · floors {PEST_CONTROL.floors}
              </h3>
              <ul className="mt-2 space-y-1.5">
                {PEST_CONTROL.details.map((d) => (
                  <li key={d} className="flex gap-2 text-[14px] leading-relaxed text-navy-800/80">
                    <span className="text-coral-500">•</span>
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[13px] italic text-navy-800/60">— {PEST_CONTROL.signedBy}</p>
            </Card>
          </section>

          {/* Towels */}
          <section id="towels">
            <SectionHeader title={POOL_TOWELS.title} subtitle="RFID-chipped — the resort knows" />
            <Card className="card-pad">
              <ul className="space-y-1.5">
                {POOL_TOWELS.points.map((p) => (
                  <li key={p} className="flex gap-2 text-[14px] leading-relaxed text-navy-800/80">
                    <span className="text-dune-500">•</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
              <a href="#/towels" className="btn-coral mt-3 w-full">
                {towels.out ? `Track towels · $${towels.exposure} at risk` : 'Open the towel counter'}
              </a>
            </Card>
          </section>

          {/* Housekeeping */}
          <section id="housekeeping">
            <SectionHeader title={HOUSEKEEPING.title} />
            <Card className="card-pad">
              <ul className="space-y-1.5">
                {HOUSEKEEPING.points.map((p) => (
                  <li key={p} className="flex gap-2 text-[14px] leading-relaxed text-navy-800/80">
                    <span className="text-sea-500">•</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
              <PhoneLink tel="0" number="0" label="Dial 0 from the room" block className="mt-3" />
            </Card>
          </section>

          {/* Wi-Fi */}
          <section id="wifi">
            <SectionHeader title="Wi-Fi" />
            <Card className="card-pad">
              <Eyebrow>Network</Eyebrow>
              <p className="mt-1 font-mono text-[17px] font-semibold text-navy-900">{WIFI.network}</p>
              <p className="mt-2 text-[14px] leading-relaxed text-navy-800/75">{WIFI.note}</p>
              <CopyButton text={WIFI.network} label="Copy network name" className="mt-3 w-full" />
            </Card>
          </section>

          {/* Vending */}
          <section id="vending">
            <SectionHeader title="Vending & ice" />
            <Card className="card-pad space-y-3">
              <Row label="Beverage machines" value={VENDING.beverage} />
              <Row label="Snack machine" value={VENDING.snack} />
              <Row label="Both" value={VENDING.directions} />
              <Row label="Ice" value={VENDING.ice} />
            </Card>
          </section>

          {/* Smoking */}
          <section id="smoking">
            <SectionHeader title="Smoking & vaping" />
            <Card className="card-pad">
              <p className="rounded-xl bg-coral-500/10 px-3 py-2.5 text-[14px] font-medium leading-snug text-coral-600">
                {SMOKING.policy}
              </p>
              <p className="mt-2.5 text-[14px] leading-relaxed text-navy-800/80">
                <span className="font-semibold text-navy-900">Designated area: </span>
                {SMOKING.designatedArea}
              </p>
            </Card>
          </section>

          {/* Checkout */}
          <section id="checkout">
            <SectionHeader title="Checkout" subtitle="Sunday, Aug 23" />
            <Card className="card-pad">
              <ul className="space-y-1.5">
                {CHECKOUT.points.map((p) => (
                  <li key={p} className="flex gap-2 text-[14px] leading-relaxed text-navy-800/80">
                    <span className="text-sea-500">•</span>
                    <span>{p}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </section>

          {/* Amenities */}
          <section id="amenities">
            <SectionHeader title="Amenities" />
            <Card className="card-pad">
              <ul className="grid grid-cols-2 gap-x-3 gap-y-2">
                {AMENITIES.map((a) => (
                  <li key={a.name} className="flex items-start gap-2 text-[14px] leading-snug text-navy-800/85">
                    <span aria-hidden>{a.icon}</span>
                    <span>{a.name}</span>
                  </li>
                ))}
              </ul>
            </Card>
          </section>

          <p className="px-1 pb-2 text-center text-[12px] text-navy-800/45">
            {TRIP.name} · reference data current as of the printed resort materials
          </p>
        </>
      )}
    </div>
  );
}

function Row({ label, value }) {
  return (
    <div>
      <p className="eyebrow">{label}</p>
      <p className="mt-0.5 text-[14.5px] leading-snug text-navy-900">{value}</p>
    </div>
  );
}

function QuickLink({ href, icon, label, alert }) {
  return (
    <a
      href={href}
      className={`card tap flex flex-col items-center gap-1 p-3 text-center ${
        alert ? 'border-coral-500/40 bg-coral-500/8' : ''
      }`}
    >
      <span className="text-[22px]" aria-hidden>
        {icon}
      </span>
      <span className="text-[12px] font-semibold leading-tight text-navy-900">{label}</span>
    </a>
  );
}

function SearchResults({ hits, query }) {
  if (!hits.length) {
    return (
      <Card className="card-pad text-center">
        <p className="text-[15px] font-semibold text-navy-900">No match for “{query}”</p>
        <p className="mt-1 text-[13.5px] text-navy-800/65">
          Try “towel”, “ice”, “dinner”, “smoking”, “checkout”.
        </p>
      </Card>
    );
  }
  return (
    <div className="space-y-3">
      <p className="px-1 text-[13px] text-navy-800/60">
        {hits.length} result{hits.length === 1 ? '' : 's'}
      </p>
      {hits.map((hit) => (
        <Card key={hit.id} className="card-pad">
          <Eyebrow>{hit.section}</Eyebrow>
          <h3 className="mt-1 text-[16px] font-semibold leading-snug text-navy-900">{hit.title}</h3>
          <ul className="mt-1.5 space-y-1">
            {hit.lines.map((line, i) => (
              <li key={i} className="text-[14px] leading-relaxed text-navy-800/80">
                {line}
              </li>
            ))}
          </ul>
        </Card>
      ))}
    </div>
  );
}

/** Flat, searchable index over every piece of reference data. */
function buildIndex() {
  const entries = [];
  const push = (section, title, lines, extraKeywords = '') =>
    entries.push({
      id: `${section}-${title}`,
      section,
      title,
      lines: lines.filter(Boolean),
      haystack: `${section} ${title} ${lines.join(' ')} ${extraKeywords}`.toLowerCase(),
    });

  for (const v of VENUES) push('Dining', v.name, [v.hoursText, v.blurb, v.warn], (v.tags || []).join(' '));
  push('Dining', 'Menus', [MENU_NOTE], 'pizza tiki cypress lounge menu');
  for (const e of RESORT_EVENTS) push('Resort events', e.name, [`${e.when} · ${e.location}`, e.conflict], 'activity free guests');
  for (const m of LIVE_MUSIC)
    push('Live music', m.artist, [`${m.instrument} · ${m.where} · ${m.when}`], 'guitar band music');
  push('Pest control', 'Mandatory inspection Wed Aug 19', [
    `${fmtTime(PEST_CONTROL.start)}–${fmtTime(PEST_CONTROL.end)}, floors ${PEST_CONTROL.floors}`,
    ...PEST_CONTROL.details,
    `— ${PEST_CONTROL.signedBy}`,
  ], 'bug exterminator inspection do not disturb dnd');
  push('Housekeeping', HOUSEKEEPING.title, HOUSEKEEPING.points, 'towels linens trash blue bag maid service dial 0');
  push('Pool towels', POOL_TOWELS.title, POOL_TOWELS.points, 'rfid hold charge $15 return bin');
  push('Wi-Fi', WIFI.network, [WIFI.note], 'wifi internet password network free');
  push('Smoking', 'Smoking & vaping policy', [SMOKING.policy, `Designated area: ${SMOKING.designatedArea}`], 'cigarette vape fine eviction garage');
  push('Vending & ice', 'Machines', [
    `Beverage: ${VENDING.beverage}`,
    `Snacks: ${VENDING.snack}`,
    VENDING.directions,
    `Ice: ${VENDING.ice}`,
  ], 'soda coke snack ice bucket floor 5 9 11');
  push('Checkout', 'Sunday Aug 23, 11:00 AM', CHECKOUT.points, 'leave keys balance folio contactless');
  push('Amenities', 'On property', AMENITIES.map((a) => a.name), 'pool lazy river hot tub gym fitness parking ev golf');
  for (const p of PROPERTY.phones) push('Contacts', p.label, [p.number, p.note], 'phone call number');

  return entries;
}
