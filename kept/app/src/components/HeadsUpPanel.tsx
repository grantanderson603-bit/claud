'use client';
import { useEffect, useState } from 'react';
import { useLiveMaybe, useRepo, useRuntime } from '@/lib/runtime';
import { headsUp, meetingTimeline, type HeadsUpResult } from '@/lib/ai/semantic';
import { noteIndexText } from '@/lib/ai/indexer';
import { AiError } from '@/lib/ai/errors';
import { openInOtherPane, openView, useWorkspace } from '@/state/workspace';
import { formatWhen } from './VersionHistory';
import { IconCollections, IconFile, IconSearch } from './Icons';

/** Heads Up: context for the open note — meeting timeline, related notes and collections. Click opens side-by-side. */
export function HeadsUpPanel() {
  const ws = useWorkspace();
  const rt = useRuntime();
  const repo = useRepo();
  const ctx = ws.context;
  const note = useLiveMaybe((r) => (ctx?.kind === 'note' ? r.getNote(ctx.id) : Promise.resolve(undefined)), [ctx?.kind, ctx && 'id' in ctx ? ctx.id : '']);
  const [result, setResult] = useState<HeadsUpResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const liveText = note ? noteIndexText(note) : '';

  // Updates as you type (debounced), for new and existing notes.
  useEffect(() => {
    if (!note) return;
    let alive = true;
    const t = setTimeout(async () => {
      setLoading(true);
      try {
        const r = rt.ai.available
          ? await headsUp(repo, rt.ai, rt.vectors, note, liveText)
          : { timeline: meetingTimeline(note, await repo.listNotes()), related: [], collections: [] };
        if (alive) {
          setResult(r);
          setError(rt.ai.available ? null : rt.ai.message);
        }
      } catch (e) {
        if (alive) setError(e instanceof AiError ? e.message : String((e as Error)?.message ?? e));
      } finally {
        if (alive) setLoading(false);
      }
    }, 1200);
    return () => {
      alive = false;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note?.id, liveText, rt.ai]);

  if (!note) {
    return (
      <div className="rp-empty">
        <p>
          <strong>Heads Up</strong>
        </p>
        <p className="muted small">Open a note and Kept surfaces past meetings with the same people, related notes and collections here.</p>
      </div>
    );
  }
  const go = (id: string, e: React.MouseEvent) => (e.metaKey || e.ctrlKey ? openView({ kind: 'note', id }) : openInOtherPane({ kind: 'note', id }));
  const empty = result && !result.timeline.length && !result.related.length && !result.collections.length;
  return (
    <div className="headsup" data-testid="headsup-panel">
      <div className="context-chip">↗ {note.title || 'Untitled'}</div>
      {error && (
        <div className="ai-error small" role="status">
          <p>{error}</p>
        </div>
      )}
      {loading && !result && (
        <div className="ai-working">
          <span className="spinner" aria-hidden="true" /> Looking for related notes…
        </div>
      )}
      {result && result.timeline.length > 0 && (
        <section data-testid="headsup-timeline">
          <h3>Meeting Timeline</h3>
          <ol className="hu-list timeline">
            {result.timeline.map((n) => (
              <li key={n.id}>
                <button type="button" className="hu-item" onClick={(e) => go(n.id, e)}>
                  <span className="hu-title">{n.title || 'Untitled'}</span>
                  <span className="muted small">{formatWhen(n.created_at)}</span>
                </button>
              </li>
            ))}
          </ol>
        </section>
      )}
      {result && result.related.length > 0 && (
        <section data-testid="headsup-related">
          <h3>Related Topic Bundle</h3>
          <ul className="hu-list">
            {result.related.map((r) => (
              <li key={r.note.id}>
                <button type="button" className="hu-item" onClick={(e) => go(r.note.id, e)}>
                  <span className="hu-title">
                    <IconFile size={13} /> {r.note.title || 'Untitled'}
                  </span>
                  {r.snippet && <span className="muted small hu-snippet">{r.snippet}</span>}
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
      {result && result.collections.length > 0 && (
        <section data-testid="headsup-collections">
          <h3>Related Collections</h3>
          <div className="chip-row">
            {result.collections.map((c) => (
              <button key={c.collection.id} type="button" className="chip add" onClick={() => openInOtherPane({ kind: 'collection', id: c.collection.id })}>
                <IconCollections size={12} /> {c.collection.name}
              </button>
            ))}
          </div>
        </section>
      )}
      {empty && !error && <p className="muted small">Nothing related yet — keep writing, or try Find More.</p>}
      <button
        type="button"
        className="btn small"
        data-testid="find-more"
        onClick={() => openInOtherPane({ kind: 'search', q: (note.title || liveText.split('\n').find(Boolean) || '').slice(0, 80), filters: { deep: true } })}
      >
        <IconSearch /> Find More
      </button>
    </div>
  );
}
