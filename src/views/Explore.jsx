import React, { useMemo, useState } from 'react';
import { Card, SectionHeader, Badge, ChipRow, MapLink, PhoneLink, ExternalLink, Eyebrow } from '../components/ui.jsx';
import { CATEGORIES, DISTANCE_FILTERS, PLACES, PELICANS, EXPLORE_DISCLAIMER } from '../data/explore.js';

export default function Explore() {
  const [category, setCategory] = useState('all');
  const [distance, setDistance] = useState('any');
  const [query, setQuery] = useState('');

  const maxMiles = DISTANCE_FILTERS.find((d) => d.id === distance)?.max ?? Infinity;
  const q = query.trim().toLowerCase();

  const results = useMemo(
    () =>
      PLACES.filter((p) => (category === 'all' ? true : p.category === category))
        .filter((p) => (p.distanceMi ?? 0) <= maxMiles)
        .filter((p) =>
          q
            ? `${p.name} ${p.desc} ${(p.tags || []).join(' ')} ${p.address || ''}`
                .toLowerCase()
                .includes(q)
            : true
        )
        .sort((a, b) => (a.distanceMi ?? 0) - (b.distanceMi ?? 0)),
    [category, maxMiles, q]
  );

  return (
    <div className="space-y-5">
      {/* Pelicans feature */}
      <Card className="overflow-hidden border-none bg-navy-800 text-white shadow-lift">
        <div className="p-5">
          <Eyebrow className="!text-foam">Sports · during your stay</Eyebrow>
          <h2 className="mt-1 font-display text-[23px] font-semibold leading-tight">
            {PELICANS.team} vs {PELICANS.homestand.opponent}
          </h2>
          <p className="mt-1 text-[14px] text-white/75">
            {PELICANS.homestand.dates} · {PELICANS.affiliation}
          </p>
          <p className="mt-2 text-[14px] leading-relaxed text-white/85">
            {PELICANS.homestand.note}
          </p>
          <div className="mt-3 rounded-xl bg-white/10 p-3 ring-1 ring-white/15">
            <p className="text-[12px] font-bold uppercase tracking-wide text-foam">
              Sat Aug 22 · {PELICANS.promo.title}
            </p>
            <p className="mt-1 text-[13.5px] text-white/85">{PELICANS.promo.detail}</p>
          </div>
          <p className="mt-3 rounded-xl bg-coral-500/25 px-3 py-2 text-[13px] font-medium leading-snug text-white ring-1 ring-coral-400/40">
            ⚠️ {PELICANS.warning}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <a href={`tel:${PELICANS.tel}`} className="chip border-transparent bg-white text-navy-900">
              📞 {PELICANS.phone}
            </a>
            <a
              href={PELICANS.scheduleUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="chip border-white/30 bg-white/10 text-white"
            >
              Schedule ↗
            </a>
            <a
              href={`https://maps.apple.com/?q=${encodeURIComponent(PELICANS.address)}`}
              target="_blank"
              rel="noopener noreferrer"
              className="chip border-white/30 bg-white/10 text-white"
            >
              📍 {PELICANS.distanceMi} mi
            </a>
          </div>
        </div>
      </Card>

      <div className="space-y-3">
        <input
          className="field"
          type="search"
          placeholder="Search restaurants, music, activities…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <ChipRow>
          {CATEGORIES.map((c) => (
            <button
              key={c.id}
              onClick={() => setCategory(c.id)}
              className={`chip ${
                category === c.id
                  ? 'border-navy-800 bg-navy-800 text-white'
                  : 'border-sand-300 bg-white text-navy-800'
              }`}
            >
              {c.label}
            </button>
          ))}
        </ChipRow>
        <ChipRow>
          {DISTANCE_FILTERS.map((d) => (
            <button
              key={d.id}
              onClick={() => setDistance(d.id)}
              className={`chip ${
                distance === d.id
                  ? 'border-sea-600 bg-sea-600 text-white'
                  : 'border-sand-300 bg-white text-navy-800'
              }`}
            >
              {d.label}
            </button>
          ))}
        </ChipRow>
      </div>

      <SectionHeader
        title={`${results.length} place${results.length === 1 ? '' : 's'}`}
        subtitle="Sorted by distance from Island Vista"
      />

      <div className="space-y-3">
        {results.map((place) => (
          <Card key={place.id} className="card-pad">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-[16.5px] font-semibold leading-snug text-navy-900">
                  {place.name}
                </h3>
                <p className="mt-0.5 text-[12.5px] font-semibold text-sea-700">
                  {place.distanceMi === 0
                    ? 'On property'
                    : `~${place.distanceMi} mi · ~${place.driveMin} min drive`}
                </p>
              </div>
              {place.distanceMi > 0 && place.distanceMi <= 4 && (
                <Badge tone="gold">Cart legal</Badge>
              )}
            </div>

            <p className="mt-2 text-[14px] leading-relaxed text-navy-800/80">{place.desc}</p>

            {place.verify && (
              <p className="mt-2 rounded-xl bg-dune-400/15 px-3 py-2 text-[13px] leading-snug text-navy-800">
                ⏱ Verify before you drive.{place.verifyNote ? ` ${place.verifyNote}` : ''}
              </p>
            )}

            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-[13.5px]">
              {place.address && <MapLink query={place.address}>Directions</MapLink>}
              {!place.address && place.name && (
                <MapLink query={`${place.name} Myrtle Beach SC`}>Directions</MapLink>
              )}
              {place.phone && <PhoneLink tel={place.tel} number={place.phone} />}
              {place.url && <ExternalLink href={place.url}>Website</ExternalLink>}
            </div>

            {place.tags?.length > 0 && (
              <div className="mt-2.5 flex flex-wrap gap-1.5">
                {place.tags.map((t) => (
                  <span
                    key={t}
                    className="rounded-full bg-sand-100 px-2 py-0.5 text-[11px] font-medium text-navy-800/70"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
          </Card>
        ))}

        {results.length === 0 && (
          <Card className="card-pad text-center">
            <p className="text-[15px] font-semibold text-navy-900">Nothing matches those filters</p>
            <button
              className="btn-ghost mt-3"
              onClick={() => {
                setCategory('all');
                setDistance('any');
                setQuery('');
              }}
            >
              Reset filters
            </button>
          </Card>
        )}
      </div>

      <Card className="card-pad">
        <p className="text-[13px] leading-relaxed text-navy-800/70">{EXPLORE_DISCLAIMER}</p>
      </Card>

      <a href="#/golf" className="btn-ghost w-full">
        🛺 Golf cart rules & rentals
      </a>
    </div>
  );
}
