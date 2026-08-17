import React, { useState } from 'react';
import { Card, SectionHeader, Badge, Avatar, Eyebrow, CopyButton } from '../components/ui.jsx';
import { useTrip } from '../store/TripStore.jsx';
import { SYNC_ENABLED, TRIP_ROW_ID } from '../lib/sync.js';
import { TRIP, PROPERTY } from '../data/trip.js';

export default function Settings() {
  const { doc, actions, sync } = useTrip();
  const [confirmReset, setConfirmReset] = useState(false);

  return (
    <div className="space-y-5">
      <section>
        <SectionHeader title="Who's on this trip" subtitle="Tap a name to change it — shared with everyone" />
        <Card>
          <ul className="divide-y divide-sand-200">
            {doc.members.map((m) => (
              <li key={m.id} className="flex items-center gap-3 px-4 py-3">
                <Avatar member={m} />
                <input
                  className="min-w-0 flex-1 border-none bg-transparent text-[16px] font-semibold text-navy-900 focus:outline-none"
                  value={m.name}
                  onChange={(e) => actions.renameMember(m.id, e.target.value)}
                  aria-label={`Name for ${m.name}`}
                />
              </li>
            ))}
          </ul>
        </Card>
      </section>

      <section>
        <SectionHeader title="Sync" />
        <Card className="card-pad">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-[15px] font-semibold text-navy-900">
                {SYNC_ENABLED ? 'Shared across all four phones' : 'This device only'}
              </p>
              <p className="mt-0.5 text-[13px] text-navy-800/65">
                {SYNC_ENABLED
                  ? `Supabase · row "${TRIP_ROW_ID}" · status: ${sync.status}`
                  : 'No backend configured — edits stay in this browser.'}
              </p>
            </div>
            <Badge tone={SYNC_ENABLED ? (sync.status === 'ok' ? 'open' : 'soon') : 'closed'}>
              {SYNC_ENABLED ? sync.status : 'local'}
            </Badge>
          </div>

          {sync.lastSyncedAt && (
            <p className="mt-2 text-[12.5px] text-navy-800/55">
              Last sync {new Date(sync.lastSyncedAt).toLocaleTimeString()}
            </p>
          )}
          {sync.error && (
            <p className="mt-2 rounded-xl bg-coral-500/10 px-3 py-2 text-[12.5px] text-coral-600">
              {sync.error}
            </p>
          )}

          {!SYNC_ENABLED && (
            <p className="mt-3 rounded-xl bg-dune-400/15 px-3 py-2.5 text-[13px] leading-relaxed text-navy-800">
              To share edits between four phones, set <code className="font-mono">VITE_SUPABASE_URL</code>{' '}
              and <code className="font-mono">VITE_SUPABASE_ANON_KEY</code> and redeploy. The README
              has the exact SQL and the five-minute setup.
            </p>
          )}
        </Card>
      </section>

      <section>
        <SectionHeader title="Install on the Home Screen" />
        <Card className="card-pad">
          <ol className="space-y-2 text-[14.5px] leading-relaxed text-navy-800/85">
            <li>1. In Safari, tap the Share button.</li>
            <li>2. Scroll to “Add to Home Screen”.</li>
            <li>3. Name it “Myrtle 2026” and tap Add.</li>
          </ol>
          <p className="mt-2 text-[13px] text-navy-800/60">
            It then opens full-screen like a native app and keeps working without signal.
          </p>
        </Card>
      </section>

      <section>
        <SectionHeader title="Share the dashboard" />
        <Card className="card-pad">
          <Eyebrow>App link</Eyebrow>
          <p className="mt-1 break-all font-mono text-[13px] text-navy-800/80">
            {typeof window !== 'undefined' ? window.location.origin : ''}
          </p>
          <CopyButton
            text={typeof window !== 'undefined' ? window.location.origin : ''}
            label="Copy link"
            className="mt-3 w-full"
          />
        </Card>
      </section>

      <section>
        <SectionHeader title="Trip" />
        <Card className="card-pad space-y-2 text-[14px] text-navy-800/80">
          <p className="font-semibold text-navy-900">{TRIP.name}</p>
          <p>Aug 17–23, 2026 · 6 nights · checkout Sun 11:00 AM</p>
          <p>{PROPERTY.name}, {PROPERTY.address}</p>
          <p className="text-[13px] text-navy-800/60">All times America/New_York.</p>
        </Card>
      </section>

      <section>
        <SectionHeader title="Danger zone" />
        <Card className="card-pad">
          <p className="text-[14px] leading-relaxed text-navy-800/80">
            Reset wipes every added event, task, note and towel entry and restores the seed data.
            {SYNC_ENABLED ? ' This affects all four phones.' : ' This affects this device only.'}
          </p>
          {confirmReset ? (
            <div className="mt-3 flex gap-2">
              <button className="btn-ghost flex-1" onClick={() => setConfirmReset(false)}>
                Cancel
              </button>
              <button
                className="btn-coral flex-1"
                onClick={() => {
                  actions.resetTrip();
                  setConfirmReset(false);
                }}
              >
                Yes, reset
              </button>
            </div>
          ) : (
            <button className="btn-ghost mt-3 w-full text-coral-600" onClick={() => setConfirmReset(true)}>
              Reset trip data
            </button>
          )}
        </Card>
      </section>
    </div>
  );
}
