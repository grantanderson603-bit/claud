'use client';
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Note } from '@/lib/types';
import { useLive, useRepo } from '@/lib/runtime';
import { excerpt, docText } from '@/lib/content';
import { open, organize, togglePin, trashNotes } from '@/lib/actions';
import { confirmDialog, openDialog } from '@/state/ui';
import { chatWith } from '@/state/chat';
import { aiUnavailable, autoOrganize } from '@/lib/aiActions';
import { registerHandle } from '@/state/handles';
import { closeViewsFor, openInOtherPane } from '@/state/workspace';
import { formatWhen } from './VersionHistory';
import { Menu } from './Menu';
import { IconCheck, IconChat, IconCollections, IconMore, IconPin, IconRestore, IconSparkle, IconSplit, IconTrash } from './Icons';

export type ListMode = 'notes' | 'trash';

function daysLeft(trashedAt: string): number {
  const ms = new Date(trashedAt).getTime() + 30 * 864e5 - Date.now();
  return Math.max(0, Math.ceil(ms / 864e5));
}

export function NotesList({
  notes,
  tabId,
  mode = 'notes',
  emptyText = 'No notes yet.',
  snippetFor,
  removeFromCollection,
}: {
  notes: Note[];
  tabId: string;
  mode?: ListMode;
  emptyText?: ReactNode;
  snippetFor?: (n: Note) => ReactNode;
  /** In a collection view, offer "Remove from collection". */
  removeFromCollection?: (ids: string[]) => void;
}) {
  const repo = useRepo();
  const [rawSelected, setSelected] = useState<Set<string>>(new Set());
  const anchor = useRef<number | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const colsByNote = useLive(
    async (r) => {
      const out: Record<string, string[]> = {};
      const names = new Map((await r.listCollections()).map((c) => [c.id, c.name]));
      await r.db.note_collections.each((row) => {
        if (row.deleted || !names.has(row.collection_id)) return;
        (out[row.note_id] ??= []).push(names.get(row.collection_id)!);
      });
      return out;
    },
    [],
    {} as Record<string, string[]>,
  );

  // Selections only count for notes still shown.
  const ids = useMemo(() => notes.map((n) => n.id), [notes]);
  const selected = useMemo(() => {
    const shown = new Set(ids);
    return new Set([...rawSelected].filter((id) => shown.has(id)));
  }, [rawSelected, ids]);
  const [rawCursor, setCursor] = useState(0);
  const cursor = Math.min(rawCursor, Math.max(0, ids.length - 1));

  const toggle = useCallback(
    (index: number, range: boolean) => {
      setSelected((prev) => {
        const next = new Set(prev);
        if (range && anchor.current !== null) {
          const [a, b] = [anchor.current, index].sort((x, y) => x - y);
          for (let i = a; i <= b; i++) next.add(ids[i]);
        } else {
          const id = ids[index];
          if (next.has(id)) next.delete(id);
          else next.add(id);
          anchor.current = index;
        }
        return next;
      });
      setCursor(index);
    },
    [ids],
  );

  const selection = useCallback(() => (selected.size ? [...selected] : ids[cursor] ? [ids[cursor]] : []), [selected, ids, cursor]);

  const bulkTrash = useCallback(async () => {
    const s = selection();
    if (!s.length) return;
    if (mode === 'trash') {
      if (await confirmDialog('Delete forever?', `${s.length} note${s.length === 1 ? '' : 's'} will be permanently deleted.`, 'Delete forever', true)) {
        await repo.deleteNotesForever(s);
        closeViewsFor('note', s);
      }
    } else await trashNotes(s);
    setSelected(new Set());
  }, [selection, mode, repo]);

  const onKey = useCallback(
    (e: KeyboardEvent): boolean => {
      if (!ids.length) return false;
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key;
      if (!mod && !e.altKey && (k === 'ArrowDown' || k === 'j' || k === 'J') && !e.shiftKey) {
        setCursor((c) => Math.min(ids.length - 1, c + 1));
        return true;
      }
      if (!mod && !e.altKey && (k === 'ArrowUp' || k === 'k' || k === 'K') && !e.shiftKey) {
        setCursor((c) => Math.max(0, c - 1));
        return true;
      }
      if (!mod && (k === 'x' || k === 'X')) {
        if (e.shiftKey) {
          if (anchor.current === null) anchor.current = cursor;
          toggle(cursor, true);
        } else toggle(cursor, false);
        return true;
      }
      if (k === 'Enter' && !e.shiftKey) {
        const id = ids[cursor];
        if (!id) return false;
        if (mod) openInOtherPane({ kind: 'note', id });
        else open({ kind: 'note', id });
        return true;
      }
      if (k === ' ' && !mod) {
        if (ids[cursor]) openDialog({ kind: 'preview', noteId: ids[cursor] });
        return true;
      }
      if (k === 'Escape' && selected.size) {
        setSelected(new Set());
        return true;
      }
      if (mod && (k === 'o' || k === 'O') && !e.shiftKey && mode === 'notes') {
        organize(selection());
        return true;
      }
      if (mod && e.shiftKey && k === 'Backspace') {
        void bulkTrash();
        return true;
      }
      if (mod && (k === 'j' || k === 'J') && selected.size) {
        chatWith(notes.filter((n) => selected.has(n.id)).map((n) => ({ id: n.id, title: n.title || 'Untitled' })));
        return true;
      }
      if (mode === 'notes' && ((mod && e.shiftKey && (k === 'o' || k === 'O')) || (e.altKey && !mod && (e.code === 'KeyO')))) {
        if (!aiUnavailable()) void autoOrganize(selection());
        return true;
      }
      return false;
    },
    [ids, cursor, toggle, selected, mode, selection, bulkTrash, notes],
  );

  useEffect(() => registerHandle(tabId, { kind: 'list', selectedIds: selection, onKey }), [tabId, selection, onKey]);

  useEffect(() => {
    listRef.current?.querySelector<HTMLElement>(`[data-index="${cursor}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [cursor]);

  const sel = [...selected];

  return (
    <div className="notes-list-wrap">
      {sel.length > 0 && (
        <div className="bulk-bar" role="toolbar" aria-label="Bulk actions" data-testid="bulk-bar">
          <span>
            <strong>{sel.length}</strong> selected
          </span>
          <button type="button" className="btn small ghost" onClick={() => setSelected(new Set(ids))}>
            Select all
          </button>
          <span className="spacer" />
          {mode === 'notes' ? (
            <>
              <button type="button" className="btn small" onClick={() => organize(sel)}>
                <IconCollections /> Organize
              </button>
              <button type="button" className="btn small" onClick={() => !aiUnavailable() && void autoOrganize(sel)} data-testid="bulk-auto-organize">
                <IconSparkle /> Auto-organize
              </button>
              <button
                type="button"
                className="btn small"
                data-testid="bulk-chat"
                onClick={() => chatWith(notes.filter((n) => selected.has(n.id)).map((n) => ({ id: n.id, title: n.title || 'Untitled' })))}
              >
                <IconChat /> Chat
              </button>
              {removeFromCollection && (
                <button type="button" className="btn small" onClick={() => removeFromCollection(sel)}>
                  Remove from collection
                </button>
              )}
              <button type="button" className="btn small danger" onClick={() => void bulkTrash()} data-testid="bulk-trash">
                <IconTrash /> Delete
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                className="btn small"
                onClick={async () => {
                  await repo.restoreNotes(sel);
                  setSelected(new Set());
                }}
              >
                <IconRestore /> Restore
              </button>
              <button type="button" className="btn small danger" onClick={() => void bulkTrash()}>
                <IconTrash /> Delete forever
              </button>
            </>
          )}
          <button type="button" className="btn small ghost" onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </div>
      )}
      {notes.length === 0 ? (
        <div className="empty-state">{emptyText}</div>
      ) : (
        <div className="notes-list" role="list" ref={listRef} data-testid="notes-list">
          {notes.map((n, i) => {
            const isSel = selected.has(n.id);
            const cols = colsByNote[n.id] ?? [];
            const snippet = snippetFor ? snippetFor(n) : excerpt(docText(n.content_json));
            return (
              <div
                key={n.id}
                role="listitem"
                data-index={i}
                data-testid="note-row"
                className={`note-row${isSel ? ' selected' : ''}${i === cursor ? ' cursor' : ''}`}
                onClick={(e) => {
                  if (e.shiftKey) {
                    e.preventDefault();
                    if (anchor.current === null) anchor.current = cursor;
                    toggle(i, true);
                    return;
                  }
                  if (selected.size) {
                    toggle(i, false);
                    return;
                  }
                  setCursor(i);
                  open({ kind: 'note', id: n.id }, e);
                }}
              >
                <button
                  type="button"
                  className={`row-check${isSel ? ' on' : ''}`}
                  aria-label={isSel ? 'Deselect' : 'Select'}
                  aria-pressed={isSel}
                  data-testid="row-check"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(i, e.shiftKey);
                  }}
                >
                  {isSel && <IconCheck size={12} />}
                </button>
                <div className="row-main">
                  <div className="row-title">
                    {n.pinned_at && <IconPin size={12} className="row-pin" />}
                    {n.title || <span className="muted">Untitled</span>}
                  </div>
                  {snippet && <div className="row-snippet">{snippet}</div>}
                  {cols.length > 0 && (
                    <div className="row-cols">
                      {cols.slice(0, 4).map((c) => (
                        <span key={c} className="mini-chip">
                          #{c}
                        </span>
                      ))}
                    </div>
                  )}
                </div>
                <div className="row-meta">
                  {mode === 'trash' && n.trashed_at ? (
                    <span className="muted small">Deletes in {daysLeft(n.trashed_at)} days</span>
                  ) : (
                    <span className="muted small">{formatWhen(n.updated_at)}</span>
                  )}
                  <span onClick={(e) => e.stopPropagation()}>
                    {mode === 'notes' ? (
                      <Menu
                        label="Note options"
                        className="row-menu"
                        trigger={<IconMore />}
                        items={[
                          { label: 'Open in split view', icon: <IconSplit />, shortcut: '⌘↩', onSelect: () => openInOtherPane({ kind: 'note', id: n.id }) },
                          { label: n.pinned_at ? 'Unpin' : 'Pin', icon: <IconPin />, onSelect: () => void togglePin('note', n.id) },
                          { label: 'Organize', icon: <IconCollections />, onSelect: () => organize([n.id]) },
                          { separator: true, label: '' },
                          { label: 'Move to Trash', icon: <IconTrash />, danger: true, onSelect: () => void trashNotes([n.id]) },
                        ]}
                      />
                    ) : (
                      <Menu
                        label="Trash options"
                        className="row-menu"
                        trigger={<IconMore />}
                        items={[
                          { label: 'Restore', icon: <IconRestore />, onSelect: () => void repo.restoreNotes([n.id]) },
                          {
                            label: 'Delete forever',
                            icon: <IconTrash />,
                            danger: true,
                            onSelect: async () => {
                              if (await confirmDialog('Delete forever?', 'This note will be permanently deleted.', 'Delete forever', true)) {
                                await repo.deleteNotesForever([n.id]);
                              }
                            },
                          },
                        ]}
                      />
                    )}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
