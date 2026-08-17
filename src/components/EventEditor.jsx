import React, { useEffect, useState } from 'react';
import { Sheet, Avatar } from './ui.jsx';
import { TRIP_DAYS } from '../data/trip.js';
import { KIND_META } from './EventCard.jsx';

const EDITABLE_KINDS = ['custom', 'food', 'music', 'sports', 'resort', 'logistics', 'alert'];

const blank = (date) => ({
  id: null,
  date: date || TRIP_DAYS[0].date,
  start: '18:00',
  end: '19:30',
  allDay: false,
  title: '',
  location: '',
  notes: '',
  who: [],
  kind: 'custom',
});

export function EventEditor({ open, event, defaultDate, members, onClose, onSave, onDelete }) {
  const [form, setForm] = useState(() => blank(defaultDate));

  useEffect(() => {
    if (!open) return;
    setForm(event ? { ...blank(defaultDate), ...event, who: event.who || [] } : blank(defaultDate));
  }, [open, event, defaultDate]);

  const set = (patch) => setForm((f) => ({ ...f, ...patch }));
  const isBaseline = event?.source === 'baseline';

  const submit = () => {
    if (!form.title.trim()) return;
    onSave({
      ...form,
      title: form.title.trim(),
      location: form.location.trim(),
      notes: form.notes.trim(),
    });
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title={event ? 'Edit event' : 'New event'}
      footer={
        <div className="flex gap-2">
          {event && (
            <button
              className="btn-ghost flex-1 text-coral-600"
              onClick={() => {
                onDelete(event);
                onClose();
              }}
            >
              {isBaseline ? 'Hide' : 'Delete'}
            </button>
          )}
          <button className="btn-primary flex-[2]" onClick={submit} disabled={!form.title.trim()}>
            Save event
          </button>
        </div>
      }
    >
      {isBaseline && (
        <p className="mb-4 rounded-xl bg-dune-400/15 px-3 py-2.5 text-[13px] leading-snug text-navy-800">
          This is a built-in trip event. Your edits are saved as an override and shared with
          everyone; "Hide" removes it from the itinerary and the calendar feed.
        </p>
      )}

      <label className="label" htmlFor="ev-title">
        What
      </label>
      <input
        id="ev-title"
        className="field"
        value={form.title}
        placeholder="Dinner at Sea Captain's House"
        onChange={(e) => set({ title: e.target.value })}
        autoFocus={!event}
      />

      <div className="mt-4">
        <span className="label">Day</span>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {TRIP_DAYS.map((d) => (
            <button
              key={d.date}
              onClick={() => set({ date: d.date })}
              className={`chip ${
                form.date === d.date
                  ? 'border-sea-600 bg-sea-600 text-white'
                  : 'border-sand-300 bg-white text-navy-800'
              }`}
            >
              {d.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between rounded-xl border border-sand-300 bg-white px-3 py-3">
        <span className="text-[15px] font-semibold text-navy-900">All day</span>
        <button
          role="switch"
          aria-checked={form.allDay}
          onClick={() => set({ allDay: !form.allDay })}
          className={`h-8 w-14 rounded-full p-1 transition-colors ${
            form.allDay ? 'bg-sea-600' : 'bg-sand-300'
          }`}
        >
          <span
            className={`block h-6 w-6 rounded-full bg-white shadow transition-transform ${
              form.allDay ? 'translate-x-6' : ''
            }`}
          />
        </button>
      </div>

      {!form.allDay && (
        <div className="mt-4 grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="ev-start">
              Starts
            </label>
            <input
              id="ev-start"
              type="time"
              className="field"
              value={form.start || ''}
              onChange={(e) => set({ start: e.target.value })}
            />
          </div>
          <div>
            <label className="label" htmlFor="ev-end">
              Ends
            </label>
            <input
              id="ev-end"
              type="time"
              className="field"
              value={form.end || ''}
              onChange={(e) => set({ end: e.target.value })}
            />
          </div>
        </div>
      )}

      <div className="mt-4">
        <label className="label" htmlFor="ev-loc">
          Where
        </label>
        <input
          id="ev-loc"
          className="field"
          value={form.location || ''}
          placeholder="3002 N Ocean Blvd"
          onChange={(e) => set({ location: e.target.value })}
        />
      </div>

      <div className="mt-4">
        <span className="label">Who's in</span>
        <div className="flex flex-wrap gap-2">
          {members.map((m) => {
            const on = form.who.includes(m.id);
            return (
              <button
                key={m.id}
                onClick={() =>
                  set({ who: on ? form.who.filter((x) => x !== m.id) : [...form.who, m.id] })
                }
                className={`chip ${
                  on ? 'border-transparent text-white' : 'border-sand-300 bg-white text-navy-800'
                }`}
                style={on ? { background: m.color } : undefined}
              >
                <Avatar member={m} size="sm" muted={!on} /> {m.name}
              </button>
            );
          })}
        </div>
      </div>

      <div className="mt-4">
        <span className="label">Type</span>
        <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
          {EDITABLE_KINDS.map((k) => (
            <button
              key={k}
              onClick={() => set({ kind: k })}
              className={`chip ${
                form.kind === k
                  ? 'border-navy-800 bg-navy-800 text-white'
                  : 'border-sand-300 bg-white text-navy-800'
              }`}
            >
              <span aria-hidden>{KIND_META[k].icon}</span> {KIND_META[k].label}
            </button>
          ))}
        </div>
      </div>

      <div className="mt-4">
        <label className="label" htmlFor="ev-notes">
          Notes
        </label>
        <textarea
          id="ev-notes"
          className="field min-h-[96px]"
          value={form.notes || ''}
          placeholder="Reservation under Anderson, 6 people"
          onChange={(e) => set({ notes: e.target.value })}
        />
      </div>
    </Sheet>
  );
}
