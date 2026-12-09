'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Editor } from '@tiptap/react';
import type { JSONContent } from '@tiptap/core';
import type { Note } from '@/lib/types';
import { useLive, useLiveMaybe, useRepo } from '@/lib/runtime';
import { copyNoteLink, open, organize, startNoteWithTemplate, togglePin, trashNotes } from '@/lib/actions';
import { isDocEmpty } from '@/lib/content';
import { confirmDialog, notYet, toast } from '@/state/ui';
import { registerHandle } from '@/state/handles';
import { closeViewsFor } from '@/state/workspace';
import { KeptEditor } from './editor/KeptEditor';
import { AiPanel, VoiceRecordings } from './AiPanel';
import { aiUnavailable, autoOrganize, startCleanUp, startVoice, useReview } from '@/lib/aiActions';
import { findKey, getFindState } from './editor/find';
import { VersionDiff, VersionList, formatWhen } from './VersionHistory';
import { Menu } from './Menu';
import {
  IconBroom, IconChevronDown, IconChevronLeft, IconCollections, IconHistory, IconLink, IconMic, IconMore, IconPin, IconPlus, IconShare,
  IconSparkle, IconTemplate, IconTrash, IconX,
} from './Icons';

const SAVE_DEBOUNCE = 300;
const VERSION_IDLE = 2000;

export function NoteView({ id, tabId }: { id: string; tabId: string }) {
  const note = useLiveMaybe((r) => r.getNote(id), [id]);
  if (note === undefined) return <div className="view-loading" aria-busy="true" />;
  if (!note) {
    return (
      <div className="empty-state">
        <p>This note no longer exists.</p>
        <button type="button" className="btn" onClick={() => closeViewsFor('note', [id])}>
          Close tab
        </button>
      </div>
    );
  }
  return <NoteBody note={note} tabId={tabId} />;
}

function NoteBody({ note, tabId }: { note: Note; tabId: string }) {
  const repo = useRepo();
  const id = note.id;
  const collections = useLive((r) => r.collectionsForNote(id), [id], []);
  const backlinks = useLive((r) => r.backlinks(id), [id], []);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [viewingId, setViewingId] = useState<string | null>(null);
  const versions = useLive((r) => (historyOpen ? r.listVersions(id) : Promise.resolve([])), [id, historyOpen], []);
  const review = useReview(note.id);
  const reviewing = !!review && review.phase !== 'error';
  const [findOpen, setFindOpen] = useState(false);
  const [findQuery, setFindQuery] = useState('');
  const [findInfo, setFindInfo] = useState({ count: 0, index: 0 });
  const findInput = useRef<HTMLInputElement>(null);

  const editorRef = useRef<Editor | null>(null);
  const [editor, setEditor] = useState<Editor | null>(null);
  const lastJson = useRef<string>(JSON.stringify(note.content_json));
  const [title, setTitle] = useState<string>(note.title);
  const titleRef = useRef<HTMLTextAreaElement>(null);
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const versionTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pending = useRef<{ title?: string; content_json?: JSONContent }>({});
  /** Contents this view saved itself; their echoes from the store must not overwrite newer typing. */
  const ownSaves = useRef<string[]>([]);
  const [initial] = useState<JSONContent>(note.content_json);

  // ───────── saving (debounced) + automatic versions on 2 s idle and blur ─────────
  const flush = useCallback(async () => {
    if (saveTimer.current) clearTimeout(saveTimer.current);
    saveTimer.current = null;
    const patch = pending.current;
    pending.current = {};
    if (patch.title === undefined && patch.content_json === undefined) return;
    if (patch.content_json !== undefined) {
      ownSaves.current = [...ownSaves.current.slice(-19), JSON.stringify(patch.content_json)];
    }
    try {
      await repo.updateNote(id, patch);
    } catch {
      /* note was deleted */
    }
  }, [repo, id]);

  const snapshot = useCallback(async () => {
    if (versionTimer.current) clearTimeout(versionTimer.current);
    versionTimer.current = null;
    await flush();
    await repo.recordVersion(id, 'edit').catch(() => null);
  }, [flush, repo, id]);

  const queueSave = useCallback(
    (patch: { title?: string; content_json?: JSONContent }) => {
      pending.current = { ...pending.current, ...patch };
      if (saveTimer.current) clearTimeout(saveTimer.current);
      saveTimer.current = setTimeout(() => void flush(), SAVE_DEBOUNCE);
      if (versionTimer.current) clearTimeout(versionTimer.current);
      versionTimer.current = setTimeout(() => void snapshot(), VERSION_IDLE);
    },
    [flush, snapshot],
  );

  useEffect(
    () => () => {
      // Leaving the note: save and snapshot right away.
      void snapshot();
    },
    [snapshot],
  );

  // Changes from elsewhere (restore, sync, template): update the editor.
  useEffect(() => {
    if (!editor) return;
    const incoming = JSON.stringify(note.content_json);
    if (incoming !== lastJson.current && !pending.current.content_json && !ownSaves.current.includes(incoming)) {
      lastJson.current = incoming;
      editor.commands.setContent(note.content_json, { emitUpdate: false });
    }
    if (note.title !== title && pending.current.title === undefined && document.activeElement !== titleRef.current) {
      // Syncing an external change (restore, sync, template) into the local title box.
      setTitle(note.title);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [note.updated_at, editor]);

  // Auto-size the title box.
  useEffect(() => {
    const el = titleRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [title]);

  // ───────── find in note ─────────
  const runFind = useCallback(
    (query: string, index: number) => {
      const ed = editorRef.current;
      if (!ed) return;
      ed.view.dispatch(ed.state.tr.setMeta(findKey, { query, index }));
      const s = getFindState(ed.state);
      setFindInfo({ count: s?.matches.length ?? 0, index: s?.index ?? 0 });
      const m = s?.matches[s.index];
      if (m) {
        const dom = ed.view.domAtPos(m.from).node as HTMLElement;
        (dom.nodeType === 3 ? dom.parentElement : dom)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      }
    },
    [],
  );

  const openFind = useCallback(() => {
    setFindOpen(true);
    setTimeout(() => {
      findInput.current?.focus();
      findInput.current?.select();
    }, 0);
  }, []);

  const stepFind = useCallback(
    (dir: 1 | -1) => {
      const ed = editorRef.current;
      if (!ed) return;
      if (!findOpen) openFind();
      const s = getFindState(ed.state);
      runFind(findQuery, (s?.index ?? 0) + dir);
    },
    [findOpen, findQuery, openFind, runFind],
  );

  const closeFind = useCallback(() => {
    if (!findOpen) return false;
    setFindOpen(false);
    runFind('', 0);
    editorRef.current?.commands.focus();
    return true;
  }, [findOpen, runFind]);

  useEffect(
    () =>
      registerHandle(tabId, {
        kind: 'note',
        noteId: id,
        find: openFind,
        findNext: () => stepFind(1),
        findPrev: () => stepFind(-1),
        closeFind,
        closeHistory: () => {
          if (!historyOpen) return false;
          setHistoryOpen(false);
          setViewingId(null);
          return true;
        },
        hasTextSelection: () => !!editorRef.current && !editorRef.current.state.selection.empty && editorRef.current.isFocused,
        flush,
      }),
    [tabId, id, openFind, stepFind, closeFind, historyOpen, flush],
  );

  // ───────── version history ─────────
  const openHistory = async () => {
    await snapshot();
    setHistoryOpen(true);
    setViewingId(null);
  };
  const viewing = versions.find((v) => v.id === viewingId) ?? null;
  const restore = async () => {
    if (!viewing) return;
    await flush();
    const restored = await repo.restoreVersion(id, viewing.id);
    lastJson.current = JSON.stringify(restored.content_json);
    editorRef.current?.commands.setContent(restored.content_json, { emitUpdate: false });
    setTitle(restored.title);
    setViewingId(null);
    setHistoryOpen(false);
    toast(`Restored the version from ${formatWhen(viewing.created_at)}. The previous text is still in version history.`);
  };

  const trashed = !!note.trashed_at;
  const pinned = !!note.pinned_at;
  const empty = isDocEmpty(note.content_json) && !(editor && !editor.isEmpty);

  return (
    <article className="note-view" data-testid="note-view" data-note-id={id}>
      <header className="view-toolbar">
        <div className="crumbs">
          {collections.slice(0, 3).map((c) => (
            <button key={c.id} type="button" className="crumb" onClick={(e) => open({ kind: 'collection', id: c.id }, e)}>
              <IconCollections size={13} /> {c.name}
            </button>
          ))}
          <span className="muted small">Edited {formatWhen(note.updated_at)}</span>
        </div>
        <div className="toolbar-actions">
          {!trashed && (
            <>
              <button
                type="button"
                className={`icon-btn${review?.kind === 'voice' ? ' on' : ''}`}
                aria-label="Voice Mode"
                title="Voice Mode — record into this note (⌃⇧N for a new voice note)"
                data-testid="voice-button"
                onClick={async () => {
                  if (aiUnavailable()) return;
                  await flush();
                  startVoice(id);
                }}
              >
                <IconMic />
              </button>
              <button
                type="button"
                className={`icon-btn${review?.kind === 'cleanup' ? ' on' : ''}`}
                aria-label="Clean Up"
                title="Clean Up (⌘⇧U)"
                data-testid="cleanup-button"
                disabled={empty}
                onClick={async () => {
                  if (aiUnavailable()) return;
                  await flush();
                  void startCleanUp(id);
                }}
              >
                <IconBroom />
              </button>
              <button type="button" className="btn ghost" onClick={() => organize([id])} data-testid="organize-button">
                <IconCollections /> Organize
              </button>
              <button
                type="button"
                className={`icon-btn${pinned ? ' on' : ''}`}
                aria-label={pinned ? 'Unpin note' : 'Pin note'}
                aria-pressed={pinned}
                title={pinned ? 'Unpin' : 'Pin to sidebar'}
                onClick={() => void togglePin('note', id)}
                data-testid="pin-note"
              >
                <IconPin />
              </button>
            </>
          )}
          <Menu
            label="Note actions"
            testId="note-menu"
            trigger={<IconMore />}
            items={[
              { label: 'Organize', icon: <IconCollections />, shortcut: '⌘O', onSelect: () => organize([id]) },
              {
                label: 'Auto-organize',
                icon: <IconSparkle />,
                shortcut: '⌃⇧O',
                testId: 'menu-auto-organize',
                onSelect: async () => {
                  if (aiUnavailable()) return;
                  await flush();
                  void autoOrganize([id]);
                },
              },
              { label: pinned ? 'Unpin' : 'Pin', icon: <IconPin />, shortcut: '⌘⇧P', onSelect: () => void togglePin('note', id) },
              { label: 'Share', icon: <IconShare />, onSelect: () => notYet('Sharing', 'the sharing update (phase 4)'), hint: 'Arrives in phase 4' },
              { label: 'View version history', icon: <IconHistory />, onSelect: () => void openHistory(), testId: 'menu-version-history' },
              { label: 'Copy link', icon: <IconLink />, shortcut: '⌃L', onSelect: () => void copyNoteLink(id) },
              { separator: true, label: '' },
              { label: 'Move to Trash', icon: <IconTrash />, danger: true, shortcut: '⌘⇧⌫', onSelect: () => void trashNotes([id]), testId: 'menu-trash' },
            ]}
          />
        </div>
      </header>

      {findOpen && (
        <div className="find-bar" role="search">
          <input
            ref={findInput}
            value={findQuery}
            placeholder="Find in note"
            aria-label="Find in note"
            onChange={(e) => {
              setFindQuery(e.target.value);
              runFind(e.target.value, 0);
            }}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                stepFind(e.shiftKey ? -1 : 1);
              } else if (e.key === 'Escape') {
                e.preventDefault();
                e.stopPropagation();
                closeFind();
              }
            }}
          />
          <span className="muted small find-count">{findQuery ? (findInfo.count ? `${findInfo.index + 1} of ${findInfo.count}` : 'No matches') : ''}</span>
          <button type="button" className="icon-btn" aria-label="Previous match" onClick={() => stepFind(-1)}>
            <IconChevronLeft />
          </button>
          <button type="button" className="icon-btn" aria-label="Next match" onClick={() => stepFind(1)}>
            <IconChevronDown />
          </button>
          <button type="button" className="icon-btn" aria-label="Close find" onClick={closeFind}>
            <IconX />
          </button>
        </div>
      )}

      <div className="note-scroll">
        <div className="note-column">
          {trashed && (
            <div className="banner" role="status">
              <IconTrash /> This note is in Trash.
              <button type="button" className="btn small" onClick={() => void repo.restoreNotes([id])}>
                Restore
              </button>
              <button
                type="button"
                className="btn small danger"
                onClick={async () => {
                  if (await confirmDialog('Delete forever?', 'This note and its version history will be permanently deleted.', 'Delete forever', true)) {
                    await repo.deleteNotesForever([id]);
                    closeViewsFor('note', [id]);
                  }
                }}
              >
                Delete forever
              </button>
            </div>
          )}

          <AiPanel noteId={id} />

          {historyOpen && (
            <VersionList
              versions={versions}
              viewingId={viewingId}
              onView={setViewingId}
              onClose={() => {
                setHistoryOpen(false);
                setViewingId(null);
              }}
            />
          )}

          {viewing && <VersionDiff note={note} version={viewing} onRestore={() => void restore()} onReturn={() => setViewingId(null)} />}
          {/* The editor stays mounted (hidden) while a version is shown, so restores land in the live editor. */}
          <div hidden={!!viewing}>
              <textarea
                ref={titleRef}
                className="note-title"
                rows={1}
                placeholder="Untitled"
                aria-label="Title"
                data-testid="note-title"
                value={title}
                readOnly={trashed}
                onChange={(e) => {
                  const v = e.target.value.replace(/\n/g, ' ');
                  setTitle(v);
                  queueSave({ title: v });
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || (e.key === 'ArrowDown' && e.currentTarget.selectionStart === e.currentTarget.value.length)) {
                    e.preventDefault();
                    editorRef.current?.commands.focus('start');
                  }
                }}
                onBlur={() => void snapshot()}
              />
              {(
                <KeptEditor
                  key={id}
                  noteId={id}
                  initial={initial}
                  editable={!trashed && !reviewing}
                  testId="note-body"
                  onReady={(ed) => {
                    editorRef.current = ed;
                    setEditor(ed);
                  }}
                  onChange={(doc) => {
                    lastJson.current = JSON.stringify(doc);
                    queueSave({ content_json: doc });
                  }}
                  onBlur={() => void snapshot()}
                />
              )}

              {empty && !trashed && (
                <div className="start-template">
                  <button
                    type="button"
                    className="btn ghost"
                    data-testid="start-with-template"
                    onClick={async () => {
                      const content = await startNoteWithTemplate(id);
                      if (content) {
                        lastJson.current = JSON.stringify(content);
                        editorRef.current?.commands.setContent(content, { emitUpdate: false });
                        const n = await repo.getNote(id);
                        if (n) setTitle(n.title);
                      }
                    }}
                  >
                    <IconTemplate /> Start with template
                  </button>
                </div>
              )}
          </div>

          <footer className="note-footer">
            <VoiceRecordings noteId={id} />
            <div className="chip-row" aria-label="Collections">
              {collections.map((c) => (
                <span key={c.id} className="chip" data-testid="note-collection-chip">
                  <button type="button" className="chip-main" onClick={(e) => open({ kind: 'collection', id: c.id }, e)}>
                    # {c.name}
                  </button>
                  {!trashed && (
                    <button type="button" className="chip-x" aria-label={`Remove from ${c.name}`} onClick={() => void repo.removeFromCollection([id], c.id)}>
                      <IconX size={12} />
                    </button>
                  )}
                </span>
              ))}
              {!trashed && (
                <button type="button" className="chip add" onClick={() => organize([id])}>
                  <IconPlus size={12} /> Add to collection
                </button>
              )}
            </div>
            {backlinks.length > 0 && (
              <section className="backlinks" data-testid="backlinks">
                <h3>Linked from</h3>
                <ul>
                  {backlinks.map((b) => (
                    <li key={b.id}>
                      <button type="button" className="link-btn" onClick={(e) => open({ kind: 'note', id: b.id }, e)}>
                        ↗ {b.title || 'Untitled'}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </footer>
        </div>
      </div>
    </article>
  );
}
