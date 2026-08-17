import React, { useMemo, useRef, useState, useEffect } from 'react';
import { Card, SectionHeader, EmptyState, Badge } from '../components/ui.jsx';
import { EventCard } from '../components/EventCard.jsx';
import { EventEditor } from '../components/EventEditor.jsx';
import { useTrip, useNow } from '../store/TripStore.jsx';
import { TRIP, TRIP_DAYS } from '../data/trip.js';
import { resolveEvents } from '../lib/doc.js';
import { todayET, describeDate, daysBetween } from '../lib/time.js';

export default function Itinerary() {
  const { doc, actions } = useTrip();
  const now = useNow(30000);
  const today = todayET(now);

  const initialDate = TRIP_DAYS.some((d) => d.date === today) ? today : TRIP.startDate;
  const [selected, setSelected] = useState(initialDate);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const stripRef = useRef(null);

  const all = useMemo(() => resolveEvents(doc), [doc]);
  const byDay = useMemo(() => {
    const map = new Map();
    for (const e of all) {
      if (!map.has(e.date)) map.set(e.date, []);
      map.get(e.date).push(e);
    }
    return map;
  }, [all]);

  const events = byDay.get(selected) || [];
  const day = describeDate(selected);
  const dayNum = daysBetween(TRIP.startDate, selected) + 1;

  // Keep the selected day chip in view.
  useEffect(() => {
    const el = stripRef.current?.querySelector('[data-selected="true"]');
    el?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' });
  }, [selected]);

  const afterTrip = all.filter((e) => daysBetween(TRIP.endDate, e.date) > 0);

  const openNew = () => {
    setEditing(null);
    setEditorOpen(true);
  };

  return (
    <div className="space-y-5">
      <div ref={stripRef} className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {TRIP_DAYS.map((d) => {
          const active = d.date === selected;
          const isToday = d.date === today;
          const count = (byDay.get(d.date) || []).length;
          return (
            <button
              key={d.date}
              data-selected={active}
              onClick={() => setSelected(d.date)}
              className={`tap flex w-[74px] shrink-0 flex-col items-center rounded-2xl border px-2 py-2.5 ${
                active
                  ? 'border-transparent bg-navy-800 text-white shadow-lift'
                  : 'border-sand-200 bg-white text-navy-900'
              }`}
            >
              <span
                className={`text-[10px] font-bold uppercase tracking-[0.12em] ${
                  active ? 'text-foam' : 'text-navy-900/45'
                }`}
              >
                {describeDate(d.date).short}
              </span>
              <span className="mt-0.5 font-display text-[22px] font-semibold leading-none">
                {Number(d.date.slice(-2))}
              </span>
              <span
                className={`mt-1.5 h-1.5 w-1.5 rounded-full ${
                  count ? (active ? 'bg-foam' : 'bg-sea-500') : 'bg-transparent'
                }`}
              />
              {isToday && (
                <span
                  className={`mt-0.5 text-[9px] font-bold uppercase ${
                    active ? 'text-white/70' : 'text-coral-500'
                  }`}
                >
                  Today
                </span>
              )}
            </button>
          );
        })}
      </div>

      <SectionHeader
        title={day.long}
        subtitle={`Day ${dayNum} of 7 · ${events.length} item${events.length === 1 ? '' : 's'}`}
        action={
          <button className="chip border-sea-600 bg-sea-600 text-white" onClick={openNew}>
            + Add
          </button>
        }
      />

      <div className="space-y-3">
        {events.length === 0 ? (
          <EmptyState icon="📅" title="Nothing on this day yet">
            Tap “+ Add” to put something on the shared itinerary.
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

      {selected === TRIP.endDate && afterTrip.length > 0 && (
        <section>
          <SectionHeader title="After you leave" subtitle="Listed so nobody plans around it" />
          <div className="space-y-3">
            {afterTrip.map((e) => (
              <EventCard key={e.id} event={e} members={doc.members} showActions={false} />
            ))}
          </div>
        </section>
      )}

      <Card className="card-pad">
        <div className="flex items-start justify-between gap-3">
          <div>
            <Badge tone="info">Export</Badge>
            <p className="mt-2 text-[15px] font-semibold text-navy-900">
              Put the whole trip on four iPhones
            </p>
            <p className="mt-1 text-[13.5px] leading-snug text-navy-800/70">
              One .ics download, or subscribe once to the live feed so edits keep syncing.
            </p>
          </div>
        </div>
        <a href="#/export" className="btn-primary mt-3 w-full">
          Calendar export & subscribe
        </a>
      </Card>

      <EventEditor
        open={editorOpen}
        event={editing}
        defaultDate={selected}
        members={doc.members}
        onClose={() => setEditorOpen(false)}
        onSave={(e) => actions.saveEvent(e)}
        onDelete={(e) => actions.deleteEvent(e.id)}
      />
    </div>
  );
}
