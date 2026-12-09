'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useLive, useLiveMaybe, useRepo } from '@/lib/runtime';
import { closeDialog, dismissDialog, dropToast, useUi, type Dialog } from '@/state/ui';
import { openInOtherPane, openView } from '@/state/workspace';
import { SHORTCUTS, detectPlatform, prettyCombo, type Platform } from '@/lib/shortcuts';
import { docText } from '@/lib/content';
import { toMarkdown } from '@/lib/content';
import { formatWhen } from './VersionHistory';
import { IconCheck, IconCollections, IconFile, IconPlus, IconSearch, IconTemplate, IconX } from './Icons';

export function DialogHost() {
  const { dialog, toasts } = useUi();
  return (
    <>
      {dialog && <DialogSwitch dialog={dialog} />}
      <div className="toasts" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.tone ?? ''}`} role="status" data-testid="toast">
            <span>{t.text}</span>
            {t.action && (
              <button
                type="button"
                className="link-btn"
                onClick={() => {
                  t.action!.run();
                  dropToast(t.id);
                }}
              >
                {t.action.label}
              </button>
            )}
            <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => dropToast(t.id)}>
              <IconX size={13} />
            </button>
          </div>
        ))}
      </div>
    </>
  );
}

function DialogSwitch({ dialog }: { dialog: Dialog }) {
  switch (dialog.kind) {
    case 'search':
      return <SearchPalette initial={dialog.initial ?? ''} />;
    case 'organize':
      return <OrganizeDialog noteIds={dialog.noteIds} />;
    case 'shortcuts':
      return <ShortcutsPanel />;
    case 'preview':
      return <PreviewDialog noteId={dialog.noteId} />;
    case 'prompt':
      return <PromptDialog d={dialog} />;
    case 'confirm':
      return <ConfirmDialog d={dialog} />;
    case 'templatePicker':
      return <TemplatePicker d={dialog} />;
    case 'lightbox':
      return <Lightbox attachmentId={dialog.attachmentId} page={dialog.page ?? null} />;
    case 'attach':
      return <AttachPicker d={dialog} />;
  }
}

function Modal({ label, children, className, onClose = closeDialog }: { label: string; children: React.ReactNode; className?: string; onClose?: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        onClose();
      }
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);
  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className={`modal ${className ?? ''}`} role="dialog" aria-modal="true" aria-label={label}>
        {children}
      </div>
    </div>
  );
}

// ───────────────────────────── Cmd+K search ─────────────────────────────

function SearchPalette({ initial }: { initial: string }) {
  const [q, setQ] = useState(initial);
  const [index, setIndex] = useState(0);
  const results = useLive((r) => r.searchTitles(q, 8), [q], []);
  const rows = q.trim() ? [{ kind: 'all' as const }, ...results.map((n) => ({ kind: 'note' as const, n }))] : results.map((n) => ({ kind: 'note' as const, n }));
  const choose = (i: number, split: boolean) => {
    const row = rows[i];
    dismissDialog();
    if (!row) {
      if (q.trim()) openView({ kind: 'search', q: q.trim() });
      return;
    }
    if (row.kind === 'all') openView({ kind: 'search', q: q.trim() });
    else if (split) openInOtherPane({ kind: 'note', id: row.n.id });
    else openView({ kind: 'note', id: row.n.id });
  };
  return (
    <Modal label="Search" className="palette">
      <div className="search-input">
        <IconSearch />
        <input
          autoFocus
          value={q}
          placeholder="Search notes by title… Enter for all results"
          aria-label="Search"
          data-testid="search-palette-input"
          onChange={(e) => {
            setQ(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setIndex((i) => Math.min(rows.length - 1, i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setIndex((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              choose(index, e.metaKey || e.ctrlKey);
            }
          }}
        />
      </div>
      <div className="palette-results" role="listbox" data-testid="search-typeahead">
        {!q.trim() && results.length > 0 && <div className="suggest-group">Recent notes</div>}
        {rows.map((row, i) =>
          row.kind === 'all' ? (
            <button key="all" type="button" role="option" aria-selected={i === index} className={`suggest-item${i === index ? ' active' : ''}`} onMouseEnter={() => setIndex(i)} onClick={() => choose(i, false)}>
              <span className="suggest-icon">
                <IconSearch size={14} />
              </span>
              <span className="suggest-label">
                See all results for “<strong>{q}</strong>”
              </span>
              <span className="suggest-hint">↩</span>
            </button>
          ) : (
            <button
              key={row.n.id}
              type="button"
              role="option"
              aria-selected={i === index}
              className={`suggest-item${i === index ? ' active' : ''}`}
              onMouseEnter={() => setIndex(i)}
              onClick={(e) => choose(i, e.metaKey || e.ctrlKey)}
            >
              <span className="suggest-icon">
                <IconFile size={14} />
              </span>
              <span className="suggest-label">{row.n.title || 'Untitled'}</span>
              <span className="suggest-hint">{formatWhen(row.n.updated_at)}</span>
            </button>
          ),
        )}
        {q.trim() && results.length === 0 && <p className="muted small pad">No titles match — press Enter to search inside notes.</p>}
      </div>
    </Modal>
  );
}

// ───────────────────────────── Organize ─────────────────────────────

function OrganizeDialog({ noteIds }: { noteIds: string[] }) {
  const repo = useRepo();
  const [q, setQ] = useState('');
  const [index, setIndex] = useState(0);
  const cols = useLive((r) => r.listCollections('title'), [], []);
  const membership = useLive(
    async (r) => {
      const counts: Record<string, number> = {};
      for (const id of noteIds) for (const c of await r.collectionsForNote(id)) counts[c.id] = (counts[c.id] ?? 0) + 1;
      return counts;
    },
    [noteIds.join()],
    {} as Record<string, number>,
  );
  const filtered = cols.filter((c) => c.name.toLowerCase().includes(q.trim().toLowerCase()));
  const canCreate = q.trim() && !cols.some((c) => c.name.toLowerCase() === q.trim().toLowerCase());
  const rows = [...filtered.map((c) => ({ kind: 'col' as const, c })), ...(canCreate ? [{ kind: 'new' as const }] : [])];
  const toggle = async (i: number) => {
    const row = rows[i];
    if (!row) return;
    if (row.kind === 'new') {
      const name = q.trim();
      const c = (await repo.findCollectionByName(name)) ?? (await repo.createCollection(name));
      await repo.addToCollection(noteIds, c.id);
      // Only clear the box if the user hasn't typed something new meanwhile.
      setQ((cur) => (cur.trim() === name ? '' : cur));
      return;
    }
    const all = (membership[row.c.id] ?? 0) === noteIds.length;
    if (all) await repo.removeFromCollection(noteIds, row.c.id);
    else await repo.addToCollection(noteIds, row.c.id);
  };
  return (
    <Modal label="Organize" className="palette">
      <div className="search-input">
        <IconCollections />
        <input
          autoFocus
          value={q}
          placeholder="Type to find or create a collection"
          aria-label="Collection"
          data-testid="organize-input"
          onChange={(e) => {
            setQ(e.target.value);
            setIndex(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setIndex((i) => Math.min(rows.length - 1, i + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setIndex((i) => Math.max(0, i - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              void toggle(index);
            }
          }}
        />
      </div>
      <p className="muted small pad-x">
        {noteIds.length === 1 ? 'Add this note to collections.' : `Add ${noteIds.length} notes to collections.`} A note can be in many.
      </p>
      <div className="palette-results" role="listbox">
        {rows.map((row, i) => {
          if (row.kind === 'new')
            return (
              <button key="new" type="button" className={`suggest-item${i === index ? ' active' : ''}`} onMouseEnter={() => setIndex(i)} onClick={() => void toggle(i)}>
                <span className="suggest-icon">
                  <IconPlus size={14} />
                </span>
                <span className="suggest-label">Create collection “{q.trim()}”</span>
              </button>
            );
          const n = membership[row.c.id] ?? 0;
          const state = n === noteIds.length ? 'on' : n > 0 ? 'some' : 'off';
          return (
            <button
              key={row.c.id}
              type="button"
              role="option"
              aria-selected={state === 'on'}
              data-testid="organize-option"
              className={`suggest-item${i === index ? ' active' : ''}`}
              onMouseEnter={() => setIndex(i)}
              onClick={() => void toggle(i)}
            >
              <span className={`box ${state}`}>{state === 'on' ? <IconCheck size={12} /> : state === 'some' ? '–' : ''}</span>
              <span className="suggest-label">{row.c.name}</span>
            </button>
          );
        })}
        {!rows.length && <p className="muted small pad">Type a name to create your first collection.</p>}
      </div>
      <div className="modal-foot">
        <button type="button" className="btn primary" onClick={() => dismissDialog()}>
          Done
        </button>
      </div>
    </Modal>
  );
}

// ───────────────────────────── Shortcuts (Cmd+/) ─────────────────────────────

function ShortcutsPanel() {
  const [platform, setPlatform] = useState<Platform>(detectPlatform());
  const sections = useMemo(() => {
    const out = new Map<string, typeof SHORTCUTS>();
    for (const s of SHORTCUTS) out.set(s.section, [...(out.get(s.section) ?? []), s]);
    return [...out.entries()];
  }, []);
  const show = (s: (typeof SHORTCUTS)[number]) => {
    const desk = platform === 'mac' ? s.mac : s.win;
    const web = platform === 'mac' ? s.macWeb : s.winWeb;
    const compact = (list: string[]) => (list.length === 9 ? `${prettyCombo(list[0], platform)} – ${prettyCombo(list[8], platform)}` : list.map((c) => prettyCombo(c, platform)).join(' or '));
    return { desk: compact(desk), web: web ? compact(web) : null };
  };
  return (
    <Modal label="Keyboard shortcuts" className="shortcuts">
      <header className="modal-head">
        <h2>Keyboard shortcuts</h2>
        <div className="seg" role="tablist">
          <button type="button" role="tab" aria-selected={platform === 'mac'} className={platform === 'mac' ? 'on' : ''} onClick={() => setPlatform('mac')}>
            Mac
          </button>
          <button type="button" role="tab" aria-selected={platform === 'win'} className={platform === 'win' ? 'on' : ''} onClick={() => setPlatform('win')}>
            Windows
          </button>
        </div>
        <button type="button" className="icon-btn" aria-label="Close" onClick={closeDialog}>
          <IconX />
        </button>
      </header>
      <p className="muted small pad-x">Where a browser reserves a key, the web version is shown in italics.</p>
      <div className="shortcut-grid" data-testid="shortcuts-panel">
        {sections.map(([name, rows]) => (
          <section key={name}>
            <h3>{name}</h3>
            <table>
              <tbody>
                {rows.map((s, i) => {
                  const k = show(s);
                  return (
                    <tr key={i}>
                      <td>
                        {s.label}
                        {s.phase && <span className="phase">{s.phase}</span>}
                      </td>
                      <td>
                        <kbd>{k.desk}</kbd>
                        {k.web && (
                          <em className="web">
                            {' '}
                            web: <kbd>{k.web}</kbd>
                          </em>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </section>
        ))}
      </div>
    </Modal>
  );
}

// ───────────────────────────── Preview (Space) ─────────────────────────────

function PreviewDialog({ noteId }: { noteId: string }) {
  const note = useLiveMaybe((r) => r.getNote(noteId), [noteId]);
  if (!note) return null;
  return (
    <Modal label="Preview" className="preview">
      <header className="modal-head">
        <h2>{note.title || 'Untitled'}</h2>
        <button
          type="button"
          className="btn small"
          onClick={() => {
            dismissDialog();
            openView({ kind: 'note', id: noteId });
          }}
        >
          Open
        </button>
        <button type="button" className="icon-btn" aria-label="Close" onClick={closeDialog}>
          <IconX />
        </button>
      </header>
      <div className="preview-body">
        <MarkdownPreview md={toMarkdown(note.content_json)} fallback={docText(note.content_json)} />
      </div>
    </Modal>
  );
}

function MarkdownPreview({ md, fallback }: { md: string; fallback: string }) {
  return <pre className="preview-md">{md.trim() || fallback || 'Empty note'}</pre>;
}

// ───────────────────────────── Prompt / confirm / template picker ─────────────────────────────

function PromptDialog({ d }: { d: Extract<Dialog, { kind: 'prompt' }> }) {
  const [v, setV] = useState(d.initial ?? '');
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => ref.current?.select(), []);
  const submit = () => {
    dismissDialog();
    d.resolve(v);
  };
  return (
    <Modal label={d.title} className="small-modal">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submit();
        }}
      >
        <h2>{d.title}</h2>
        <label className="field">
          <span>{d.label}</span>
          <input ref={ref} autoFocus value={v} placeholder={d.placeholder} onChange={(e) => setV(e.target.value)} data-testid="prompt-input" />
        </label>
        <div className="modal-foot">
          <button type="button" className="btn ghost" onClick={closeDialog}>
            Cancel
          </button>
          <button type="submit" className="btn primary" data-testid="prompt-ok">
            {d.confirm}
          </button>
        </div>
      </form>
    </Modal>
  );
}

function ConfirmDialog({ d }: { d: Extract<Dialog, { kind: 'confirm' }> }) {
  return (
    <Modal label={d.title} className="small-modal">
      <h2>{d.title}</h2>
      <p className="muted">{d.body}</p>
      <div className="modal-foot">
        <button type="button" className="btn ghost" onClick={closeDialog}>
          Cancel
        </button>
        <button
          type="button"
          autoFocus
          className={`btn ${d.danger ? 'danger solid' : 'primary'}`}
          data-testid="confirm-ok"
          onClick={() => {
            dismissDialog();
            d.resolve(true);
          }}
        >
          {d.confirm}
        </button>
      </div>
    </Modal>
  );
}

function TemplatePicker({ d }: { d: Extract<Dialog, { kind: 'templatePicker' }> }) {
  const templates = useLive((r) => r.listTemplates(), [], []);
  const [q, setQ] = useState('');
  const list = templates.filter((t) => t.name.toLowerCase().includes(q.toLowerCase()));
  return (
    <Modal label="Start with template" className="palette">
      <div className="search-input">
        <IconTemplate />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a template" aria-label="Find a template" />
      </div>
      <div className="palette-results" data-testid="template-picker">
        {list.map((t) => (
          <button
            key={t.id}
            type="button"
            className="suggest-item"
            onClick={() => {
              dismissDialog();
              d.resolve(t.id);
            }}
          >
            <span className="suggest-icon">
              <IconTemplate size={14} />
            </span>
            <span className="suggest-label">{t.name}</span>
          </button>
        ))}
        {!list.length && <p className="muted small pad">No templates match.</p>}
      </div>
    </Modal>
  );
}

// ───────────────────────────── Lightbox (images & PDFs) ─────────────────────────────

function Lightbox({ attachmentId, page }: { attachmentId: string; page: number | null }) {
  const att = useLiveMaybe((r) => r.getAttachment(attachmentId), [attachmentId]);
  const [url, setUrl] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);
  useEffect(() => {
    let alive = true;
    void import('./editor/nodeViews').then(({ attachmentUrl }) =>
      attachmentUrl(attachmentId).then((u) => {
        if (!alive) return;
        if (u) setUrl(u);
        else setMissing(true);
      }),
    );
    return () => {
      alive = false;
    };
  }, [attachmentId]);
  const isPdf = att?.kind === 'pdf';
  return (
    <Modal label="File" className="lightbox">
      <header className="modal-head">
        <h2>
          {att?.name ?? 'File'}
          {page ? <span className="muted small"> · page {page}</span> : null}
        </h2>
        {att && (
          <button
            type="button"
            className="btn small"
            onClick={() => {
              dismissDialog();
              openView({ kind: 'note', id: att.note_id });
            }}
          >
            Open note
          </button>
        )}
        <button type="button" className="icon-btn" aria-label="Close" onClick={closeDialog}>
          <IconX />
        </button>
      </header>
      <div className="lightbox-body" data-testid="lightbox">
        {missing ? (
          <p className="muted pad">This file isn’t available on this device yet.</p>
        ) : !url ? (
          <div className="view-loading" aria-busy="true" />
        ) : isPdf ? (
          <iframe title={att?.name ?? 'PDF'} src={`${url}#page=${page ?? 1}`} className="lightbox-pdf" />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={url} alt={att?.name ?? ''} className="lightbox-img" />
        )}
      </div>
    </Modal>
  );
}

// ───────────────────────────── Chat: attach notes / collections ─────────────────────────────

function AttachPicker({ d }: { d: Extract<Dialog, { kind: 'attach' }> }) {
  const [q, setQ] = useState('');
  const notes = useLive((r) => r.searchTitles(q, 8), [q], []);
  const cols = useLive((r) => r.listCollections('title'), [], []);
  const [picked, setPicked] = useState<{ notes: { id: string; title: string }[]; collections: { id: string; name: string }[] }>({ notes: [], collections: [] });
  const matchingCols = cols.filter((c) => c.name.toLowerCase().includes(q.toLowerCase())).slice(0, 6);
  const has = (kind: 'notes' | 'collections', id: string) => (picked[kind] as { id: string }[]).some((x) => x.id === id);
  const toggleNote = (id: string, title: string) =>
    setPicked((p) => ({ ...p, notes: has('notes', id) ? p.notes.filter((n) => n.id !== id) : [...p.notes, { id, title }] }));
  const toggleCol = (id: string, name: string) =>
    setPicked((p) => ({ ...p, collections: has('collections', id) ? p.collections.filter((c) => c.id !== id) : [...p.collections, { id, name }] }));
  return (
    <Modal label="Add context" className="palette">
      <div className="search-input">
        <IconPlus />
        <input autoFocus value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find notes or collections to add to the chat" aria-label="Find notes or collections" />
      </div>
      <div className="palette-results" data-testid="attach-picker">
        {notes.length > 0 && <div className="suggest-group">Notes</div>}
        {notes.map((n) => (
          <button key={n.id} type="button" className="suggest-item" onClick={() => toggleNote(n.id, n.title || 'Untitled')}>
            <span className={`box ${has('notes', n.id) ? 'on' : 'off'}`}>{has('notes', n.id) ? <IconCheck size={12} /> : ''}</span>
            <span className="suggest-label">{n.title || 'Untitled'}</span>
          </button>
        ))}
        {matchingCols.length > 0 && <div className="suggest-group">Collections</div>}
        {matchingCols.map((c) => (
          <button key={c.id} type="button" className="suggest-item" onClick={() => toggleCol(c.id, c.name)}>
            <span className={`box ${has('collections', c.id) ? 'on' : 'off'}`}>{has('collections', c.id) ? <IconCheck size={12} /> : ''}</span>
            <span className="suggest-label">#{c.name}</span>
          </button>
        ))}
      </div>
      <div className="modal-foot">
        <button type="button" className="btn ghost" onClick={closeDialog}>
          Cancel
        </button>
        <button
          type="button"
          className="btn primary"
          data-testid="attach-done"
          onClick={() => {
            dismissDialog();
            d.resolve(picked);
          }}
        >
          Add {picked.notes.length + picked.collections.length || ''}
        </button>
      </div>
    </Modal>
  );
}
