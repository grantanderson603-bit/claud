'use client';
import { useMemo } from 'react';
import type { Note, NoteVersion } from '@/lib/types';
import { inlineDiff, diffStats } from '@/lib/diff';
import { IconRestore, IconX } from './Icons';

export function formatWhen(iso: string): string {
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  const time = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  if (sameDay) return `Today, ${time}`;
  const y = new Date(now);
  y.setDate(now.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `Yesterday, ${time}`;
  return `${d.toLocaleDateString([], { month: 'short', day: 'numeric', year: d.getFullYear() === now.getFullYear() ? undefined : 'numeric' })}, ${time}`;
}

const REASON: Record<NoteVersion['reason'], string> = {
  edit: 'Edited',
  restore: 'Restored',
  cleanup: 'Clean Up',
  voice: 'Voice',
  chat: 'Chat',
  import: 'Imported',
};

/** The list that appears above the note title. */
export function VersionList({
  versions,
  viewingId,
  onView,
  onClose,
}: {
  versions: NoteVersion[];
  viewingId: string | null;
  onView: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <section className="version-panel" aria-label="Version history" data-testid="version-history">
      <header className="version-head">
        <strong>Version history</strong>
        <span className="muted">{versions.length} saved version{versions.length === 1 ? '' : 's'}</span>
        <button type="button" className="icon-btn" aria-label="Close version history" onClick={onClose}>
          <IconX />
        </button>
      </header>
      {versions.length === 0 ? (
        <p className="muted small pad">No versions yet. Kept saves one automatically as the note changes.</p>
      ) : (
        <ol className="version-list">
          {versions.map((v) => (
            <li key={v.id}>
              <button type="button" className={`version-item${viewingId === v.id ? ' active' : ''}`} onClick={() => onView(v.id)}>
                <span className="version-when">{formatWhen(v.created_at)}</span>
                <span className="version-meta">
                  {REASON[v.reason]}
                  {v.author_label ? ` · ${v.author_label}` : ''}
                </span>
                {viewingId === v.id && <span className="pill">Viewing</span>}
              </button>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}

/** Inline diff of a version against the current note: red = removed, blue = added. */
export function VersionDiff({
  note,
  version,
  onRestore,
  onReturn,
}: {
  note: Note;
  version: NoteVersion;
  onRestore: () => void;
  onReturn: () => void;
}) {
  const current = `${note.title}\n\n${note.content_md}`;
  const old = `${version.title}\n\n${version.content_md}`;
  const parts = useMemo(() => inlineDiff(current, old), [current, old]);
  const stats = diffStats(parts);
  return (
    <div className="version-view" data-testid="version-diff">
      <div className="version-actions">
        <span className="muted small">
          Viewing {formatWhen(version.created_at)} ·{' '}
          <span className="diff-legend removed">{stats.removed} removed</span> ·{' '}
          <span className="diff-legend added">{stats.added} added</span>
        </span>
        <span className="spacer" />
        <button type="button" className="btn primary" onClick={onRestore} data-testid="restore-version">
          <IconRestore /> Restore version
        </button>
        <button type="button" className="btn" onClick={onReturn}>
          <IconX /> Return to editing
        </button>
      </div>
      <div className="diff-body">
        {parts.map((p, i) =>
          p.kind === 'same' ? (
            <span key={i}>{p.text}</span>
          ) : p.kind === 'added' ? (
            <ins key={i} className="diff-added">
              {p.text}
            </ins>
          ) : (
            <del key={i} className="diff-removed">
              {p.text}
            </del>
          ),
        )}
      </div>
    </div>
  );
}
