'use client';
import { useEffect, useState } from 'react';
import { useLive, useRuntime } from '@/lib/runtime';
import type { SyncStatus } from '@/lib/sync/syncEngine';
import { IconCheck, IconCloud } from './Icons';

export function useSyncStatus(): SyncStatus {
  const { sync } = useRuntime();
  const [s, setS] = useState(sync.status);
  useEffect(() => sync.subscribe(setS), [sync]);
  return s;
}

/** "Up to date" / "N changes waiting" — shown in the profile menu and Settings. */
export function SyncStatusLine() {
  const s = useSyncStatus();
  const pending = useLive((r) => r.pendingChangeCount(), [], 0);
  const waiting = `${pending} change${pending === 1 ? '' : 's'} waiting`;
  let text: string;
  let tone = 'ok';
  if (s.state === 'local-only') {
    text = 'On this device only — sync not set up';
    tone = 'muted';
  } else if (s.state === 'offline') {
    text = pending ? `Offline · ${waiting}` : 'Offline · up to date';
    tone = 'warn';
  } else if (s.state === 'error') {
    text = pending ? `Sync problem · ${waiting}` : 'Sync problem';
    tone = 'warn';
  } else if (s.state === 'syncing') {
    text = pending ? `Syncing ${pending} change${pending === 1 ? '' : 's'}…` : 'Syncing…';
  } else {
    text = pending ? waiting : 'Up to date';
    if (pending) tone = 'warn';
  }
  return (
    <div className={`sync-line ${tone}`} data-testid="sync-status" title={s.error ?? undefined}>
      {text === 'Up to date' ? <IconCheck size={14} /> : <IconCloud size={14} />}
      <span>{text}</span>
    </div>
  );
}
