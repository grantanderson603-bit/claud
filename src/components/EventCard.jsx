import React from 'react';
import { Badge, MapLink } from './ui.jsx';
import { splitTime, fmtTime } from '../lib/time.js';
import { buildSingleEvent, downloadIcs, icsFilename } from '../lib/ics.js';
import { googleCalendarUrl } from '../lib/gcal.js';

export const KIND_META = {
  alert: { label: 'Alert', icon: '⚠️', accent: 'border-l-coral-500', tone: 'alert' },
  logistics: { label: 'Logistics', icon: '🧳', accent: 'border-l-navy-700', tone: 'info' },
  resort: { label: 'Resort', icon: '🏨', accent: 'border-l-dune-500', tone: 'gold' },
  music: { label: 'Live music', icon: '🎸', accent: 'border-l-sea-500', tone: 'open' },
  sports: { label: 'Sports', icon: '⚾', accent: 'border-l-navy-700', tone: 'info' },
  food: { label: 'Food', icon: '🍽️', accent: 'border-l-coral-400', tone: 'alert' },
  note: { label: 'Note', icon: '📌', accent: 'border-l-sand-300', tone: 'info' },
  custom: { label: 'Plan', icon: '📝', accent: 'border-l-sea-500', tone: 'open' },
};

export function kindMeta(kind) {
  return KIND_META[kind] || KIND_META.custom;
}

export function EventTime({ event }) {
  if (event.allDay || event.timeTBD) {
    return (
      <div className="w-[68px] shrink-0 pt-0.5">
        <div className="text-[15px] font-bold leading-none text-navy-900/70">
          {event.timeTBD ? 'TBD' : 'All day'}
        </div>
        {event.timeTBD && (
          <div className="mt-1 text-[10px] font-semibold uppercase tracking-wide text-coral-600">
            verify
          </div>
        )}
      </div>
    );
  }
  const { value, suffix } = splitTime(event.start);
  return (
    <div className="w-[68px] shrink-0 pt-0.5">
      <div className="font-display text-[22px] font-semibold leading-none text-navy-900">{value}</div>
      <div className="mt-0.5 text-[11px] font-bold uppercase tracking-wide text-navy-900/50">
        {suffix}
      </div>
      {event.end && (
        <div className="mt-1 text-[11px] leading-none text-navy-900/40">to {fmtTime(event.end)}</div>
      )}
    </div>
  );
}

export function EventCard({ event, members = [], onEdit, showActions = true }) {
  const meta = kindMeta(event.kind);
  const who = (event.who || [])
    .map((id) => members.find((m) => m.id === id))
    .filter(Boolean);

  const isConflict = event.status === 'conflict';
  const isMissed = event.status === 'missed';

  return (
    <article
      className={`card border-l-4 ${meta.accent} ${isMissed ? 'opacity-60' : ''} overflow-hidden`}
    >
      <div className="flex gap-3 p-4">
        <EventTime event={event} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge tone={meta.tone}>
              <span aria-hidden>{meta.icon}</span> {meta.label}
            </Badge>
            {event.source === 'user' && <Badge tone="info">Added</Badge>}
            {isConflict && <Badge tone="alert">Conflict</Badge>}
            {isMissed && <Badge tone="closed">After you leave</Badge>}
            {event.unconfirmed && <Badge tone="soon">Unconfirmed</Badge>}
          </div>

          <h3 className="mt-2 text-[17px] font-semibold leading-snug text-navy-900">
            {event.title}
          </h3>

          {event.location && (
            <div className="mt-1 text-[13.5px] leading-snug">
              <MapLink query={event.location}>{event.location}</MapLink>
            </div>
          )}

          {event.notes && (
            <p className="mt-2 whitespace-pre-wrap text-[14px] leading-relaxed text-navy-800/75">
              {event.notes}
            </p>
          )}

          {who.length > 0 && (
            <div className="mt-2.5 flex items-center gap-1.5">
              {who.map((m) => (
                <span
                  key={m.id}
                  className="rounded-full px-2 py-0.5 text-[11px] font-bold text-white"
                  style={{ background: m.color }}
                >
                  {m.name}
                </span>
              ))}
            </div>
          )}

          {showActions && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                className="chip border-sea-500/30 bg-sea-500/10 text-sea-700"
                onClick={() =>
                  downloadIcs(buildSingleEvent(event), icsFilename(event.title))
                }
              >
                <span aria-hidden></span> Add to Calendar
              </button>
              <a
                className="chip border-sand-300 bg-white text-navy-800"
                href={googleCalendarUrl(event)}
                target="_blank"
                rel="noopener noreferrer"
              >
                Google
              </a>
              {onEdit && (
                <button
                  className="chip border-sand-300 bg-white text-navy-800"
                  onClick={() => onEdit(event)}
                >
                  Edit
                </button>
              )}
            </div>
          )}
        </div>
      </div>
    </article>
  );
}
