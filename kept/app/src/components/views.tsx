'use client';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { JSONContent } from '@tiptap/core';
import { useLive, useLiveMaybe, useRepo, useRuntime } from '@/lib/runtime';
import type { NoteSource, SearchFilters, SortKey, Template } from '@/lib/types';
import { createNote, exportAll, importAndReport, lastImport, onImport, open, togglePin, trashCollections } from '@/lib/actions';
import { confirmDialog, notYet, prompt, toast } from '@/state/ui';
import { chatWith } from '@/state/chat';
import { deepSearch, type SemanticHit } from '@/lib/ai/semantic';
import { MODELS } from '@/lib/ai/config';
import { openDialog } from '@/state/ui';
import { closeViewsFor, openView } from '@/state/workspace';
import { modLabel } from '@/lib/shortcuts';
import { NotesList } from './NotesList';
import { KeptEditor } from './editor/KeptEditor';
import { Menu } from './Menu';
import { formatWhen } from './VersionHistory';
import { SyncStatusLine } from './SyncStatus';
import {
  IconCheck, IconCollections, IconDownload, IconMore, IconNewNote, IconPin, IconPlus, IconRestore, IconSearch, IconShare, IconTemplate,
  IconTrash, IconUpload,
} from './Icons';

function SortSelect({ value, onChange }: { value: SortKey; onChange: (s: SortKey) => void }) {
  return (
    <label className="sort-select">
      <span className="sr-only">Sort by</span>
      <select value={value} onChange={(e) => onChange(e.target.value as SortKey)} aria-label="Sort by">
        <option value="updated">Last modified</option>
        <option value="created">Created</option>
        <option value="title">Title</option>
      </select>
    </label>
  );
}

function useDropImport() {
  const [over, setOver] = useState(false);
  return {
    over,
    props: {
      onDragOver: (e: React.DragEvent) => {
        if ([...e.dataTransfer.types].includes('Files')) {
          e.preventDefault();
          setOver(true);
        }
      },
      onDragLeave: () => setOver(false),
      onDrop: (e: React.DragEvent) => {
        if (!e.dataTransfer.files.length) return;
        e.preventDefault();
        setOver(false);
        void importAndReport([...e.dataTransfer.files]);
      },
    },
  };
}

// ───────────────────────────── Home (notes) ─────────────────────────────

export function HomeView({ tabId }: { tabId: string }) {
  const [sort, setSort] = useState<SortKey>('updated');
  const notes = useLive((r) => r.listNotes({ sort }), [sort], null as never);
  const drop = useDropImport();
  const greeting = useMemo(() => {
    const h = new Date().getHours();
    return h < 12 ? 'Good morning' : h < 18 ? 'Good afternoon' : 'Good evening';
  }, []);
  return (
    <section className={`list-view${drop.over ? ' drop-over' : ''}`} {...drop.props} data-testid="home-view">
      <header className="list-header">
        <div>
          <p className="eyebrow">{greeting}</p>
          <h1>Notes</h1>
        </div>
        <div className="list-header-actions">
          <SortSelect value={sort} onChange={setSort} />
          <button type="button" className="btn primary" onClick={() => void createNote({ inCollection: false })}>
            <IconNewNote /> New note
          </button>
        </div>
      </header>
      <p className="hint muted small">
        Tip: press {modLabel()}V here to turn your clipboard into a note, or drop .md / .txt / Mem export .zip files to import.
      </p>
      {notes === null ? (
        <div className="view-loading" aria-busy="true" />
      ) : (
        <NotesList
          notes={notes}
          tabId={tabId}
          emptyText={
            <>
              <p>
                <strong>Nothing kept yet.</strong>
              </p>
              <p className="muted">Create a note, paste something, or drop Markdown files here to import them.</p>
              <button type="button" className="btn primary" onClick={() => void createNote({ inCollection: false })}>
                <IconNewNote /> Create your first note
              </button>
            </>
          }
        />
      )}
    </section>
  );
}

// ───────────────────────────── Collections ─────────────────────────────

export function CollectionsView() {
  const repo = useRepo();
  const [sort, setSort] = useState<SortKey>('title');
  const cols = useLive((r) => r.listCollections(sort), [sort], []);
  const counts = useLive((r) => r.noteCountByCollection(), [], {} as Record<string, number>);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const anchor = useRef<number | null>(null);
  const newCollection = async () => {
    const name = await prompt('New collection', 'Name', { placeholder: 'e.g. Trips', confirm: 'Create' });
    if (!name?.trim()) return;
    const existing = await repo.findCollectionByName(name);
    const c = existing ?? (await repo.createCollection(name));
    openView({ kind: 'collection', id: c.id });
  };
  const sel = [...selected];
  return (
    <section className="list-view" data-testid="collections-view">
      <header className="list-header">
        <div>
          <h1>Collections</h1>
          <p className="muted small">A note can live in as many collections as you like.</p>
        </div>
        <div className="list-header-actions">
          <SortSelect value={sort} onChange={setSort} />
          <button type="button" className="btn primary" onClick={() => void newCollection()}>
            <IconPlus /> New collection
          </button>
        </div>
      </header>
      {sel.length > 0 && (
        <div className="bulk-bar" role="toolbar" aria-label="Bulk actions">
          <span>
            <strong>{sel.length}</strong> selected
          </span>
          <span className="spacer" />
          <button type="button" className="btn small" onClick={() => chatWith([], cols.filter((c) => selected.has(c.id)).map((c) => ({ id: c.id, name: c.name })))}>
            Chat
          </button>
          <button
            type="button"
            className="btn small danger"
            onClick={async () => {
              await trashCollections(sel);
              setSelected(new Set());
            }}
          >
            <IconTrash /> Delete
          </button>
          <button type="button" className="btn small ghost" onClick={() => setSelected(new Set())}>
            Clear
          </button>
        </div>
      )}
      {cols.length === 0 ? (
        <div className="empty-state">
          <p>
            <strong>No collections yet.</strong>
          </p>
          <p className="muted">Type # in a note, use Organize ({modLabel()}O), or create one here.</p>
        </div>
      ) : (
        <div className="notes-list" role="list">
          {cols.map((c, i) => {
            const isSel = selected.has(c.id);
            const toggle = (range: boolean) =>
              setSelected((prev) => {
                const next = new Set(prev);
                if (range && anchor.current !== null) {
                  const [a, b] = [anchor.current, i].sort((x, y) => x - y);
                  for (let k = a; k <= b; k++) next.add(cols[k].id);
                } else {
                  if (next.has(c.id)) next.delete(c.id);
                  else next.add(c.id);
                  anchor.current = i;
                }
                return next;
              });
            return (
              <div
                key={c.id}
                role="listitem"
                className={`note-row${isSel ? ' selected' : ''}`}
                data-testid="collection-row"
                onClick={(e) => {
                  if (e.shiftKey || selected.size) return toggle(e.shiftKey);
                  open({ kind: 'collection', id: c.id }, e);
                }}
              >
                <button
                  type="button"
                  className={`row-check${isSel ? ' on' : ''}`}
                  aria-label={isSel ? 'Deselect' : 'Select'}
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(e.shiftKey);
                  }}
                >
                  {isSel && <IconCheck size={12} />}
                </button>
                <div className="row-main">
                  <div className="row-title">
                    {c.pinned_at && <IconPin size={12} className="row-pin" />}
                    <IconCollections size={14} /> {c.name}
                  </div>
                  {c.description && <div className="row-snippet">{c.description}</div>}
                </div>
                <div className="row-meta">
                  <span className="muted small">
                    {counts[c.id] ?? 0} note{(counts[c.id] ?? 0) === 1 ? '' : 's'}
                  </span>
                  <span onClick={(e) => e.stopPropagation()}>
                    <Menu
                      label="Collection options"
                      className="row-menu"
                      trigger={<IconMore />}
                      items={[
                        { label: c.pinned_at ? 'Unpin' : 'Pin', icon: <IconPin />, onSelect: () => void togglePin('collection', c.id) },
                        { label: 'Delete', icon: <IconTrash />, danger: true, onSelect: () => void trashCollections([c.id]) },
                      ]}
                    />
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}

export function CollectionView({ id, tabId }: { id: string; tabId: string }) {
  const repo = useRepo();
  const col = useLiveMaybe((r) => r.getCollection(id), [id]);
  const [sort, setSort] = useState<SortKey>('updated');
  const notes = useLive((r) => r.listNotes({ collectionId: id, sort }), [id, sort], []);
  const templates = useLive((r) => r.listTemplates(), [], []);
  const [name, setName] = useState<string | null>(null);
  const [desc, setDesc] = useState<string | null>(null);
  if (col === undefined) return <div className="view-loading" aria-busy="true" />;
  if (!col) return <div className="empty-state">This collection no longer exists.</div>;
  const associated = templates.filter((t) => t.collection_ids.includes(id));
  const save = (patch: { name?: string; description?: string }) => void repo.updateCollection(id, patch);
  return (
    <section className="list-view" data-testid="collection-view">
      <header className="list-header">
        <div className="grow">
          <p className="eyebrow">
            <IconCollections size={13} /> Collection
          </p>
          <input
            className="collection-name"
            aria-label="Collection name"
            value={name ?? col.name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              if (name !== null && name.trim() && name !== col.name) save({ name: name.trim() });
              setName(null);
            }}
            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
          />
          <textarea
            className="collection-desc"
            aria-label="Description"
            placeholder="Add a description…"
            rows={1}
            value={desc ?? col.description}
            onChange={(e) => setDesc(e.target.value)}
            onBlur={() => {
              if (desc !== null && desc !== col.description) save({ description: desc });
              setDesc(null);
            }}
          />
        </div>
        <div className="list-header-actions">
          <SortSelect value={sort} onChange={setSort} />
          <button
            type="button"
            className={`icon-btn${col.pinned_at ? ' on' : ''}`}
            aria-label={col.pinned_at ? 'Unpin collection' : 'Pin collection'}
            aria-pressed={!!col.pinned_at}
            onClick={() => void togglePin('collection', id)}
          >
            <IconPin />
          </button>
          <button type="button" className="icon-btn" aria-label="Share collection" title="Sharing arrives in phase 4" onClick={() => notYet('Sharing', 'the sharing update (phase 4)')}>
            <IconShare />
          </button>
          <Menu
            label="Collection actions"
            trigger={<IconMore />}
            items={[
              { label: col.pinned_at ? 'Unpin' : 'Pin', icon: <IconPin />, onSelect: () => void togglePin('collection', id) },
              { label: 'Share', icon: <IconShare />, onSelect: () => notYet('Sharing', 'the sharing update (phase 4)'), hint: 'Arrives in phase 4' },
              { separator: true, label: '' },
              { label: 'Move to Trash', icon: <IconTrash />, danger: true, onSelect: () => void trashCollections([id]) },
            ]}
          />
          <button type="button" className="btn primary" onClick={() => void createNote()}>
            <IconNewNote /> New note
          </button>
        </div>
      </header>
      {associated.length > 0 && (
        <div className="chip-row tpl-row">
          <span className="muted small">Templates:</span>
          {associated.map((t) => (
            <button
              key={t.id}
              type="button"
              className="chip add"
              onClick={async () => {
                const { resolveTemplate } = await import('@/lib/actions');
                const res = await resolveTemplate(t.id);
                if (!res) return;
                const nid = await createNote({ title: res.name, content: res.content });
                for (const cid of res.collectionIds) await repo.addToCollection([nid], cid);
              }}
            >
              <IconTemplate size={12} /> {t.name}
            </button>
          ))}
        </div>
      )}
      <NotesList
        notes={notes}
        tabId={tabId}
        emptyText={<p className="muted">No notes in this collection yet. Type #{col.name} in any note to add it.</p>}
        removeFromCollection={(ids) => void repo.removeFromCollection(ids, id)}
      />
    </section>
  );
}

// ───────────────────────────── Search ─────────────────────────────

export function SearchView({ q, filters: initialFilters, tabId }: { q: string; filters?: SearchFilters; tabId: string }) {
  const [query, setQuery] = useState(q);
  const [filters, setFilters] = useState<SearchFilters>(initialFilters ?? {});
  const hits = useLive((r) => r.search(query, filters), [query, JSON.stringify(filters)], []);
  const cols = useLive((r) => r.listCollections(), [], []);
  const byId = useMemo(() => new Map(hits.map((h) => [h.note.id, h])), [hits]);
  const set = (patch: Partial<SearchFilters>) => setFilters((f) => ({ ...f, ...patch }));
  const sources: NoteSource[] = ['typed', 'import', 'voice', 'clip', 'email', 'api', 'share', 'chat'];
  return (
    <section className="list-view" data-testid="search-view">
      <header className="list-header">
        <div className="grow">
          <div className="search-input big">
            <IconSearch />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search your notes" aria-label="Search query" autoFocus />
          </div>
        </div>
      </header>
      <div className="filters" role="group" aria-label="Filters">
        <select aria-label="Collection" value={filters.collectionId ?? ''} onChange={(e) => set({ collectionId: e.target.value || null })}>
          <option value="">All collections</option>
          {cols.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <label>
          From <input type="date" value={filters.from ?? ''} onChange={(e) => set({ from: e.target.value || null })} />
        </label>
        <label>
          To <input type="date" value={filters.to ?? ''} onChange={(e) => set({ to: e.target.value || null })} />
        </label>
        <select aria-label="Source" value={filters.source ?? ''} onChange={(e) => set({ source: (e.target.value || null) as NoteSource | null })}>
          <option value="">Any source</option>
          {sources.map((s) => (
            <option key={s} value={s}>
              {s[0].toUpperCase() + s.slice(1)}
            </option>
          ))}
        </select>
        <label className="check">
          <input type="checkbox" checked={!!filters.hasAttachment} onChange={(e) => set({ hasAttachment: e.target.checked })} /> Has attachment
        </label>
      </div>
      <p className="muted small results-count" data-testid="results-count">
        {hits.length} result{hits.length === 1 ? '' : 's'}
        {query ? ` for “${query}”` : ''}
      </p>
      <NotesList
        notes={hits.map((h) => h.note)}
        tabId={tabId}
        emptyText="No keyword matches. Try fewer words or clear a filter."
        snippetFor={(n) => {
          const h = byId.get(n.id);
          if (!h?.excerpt) return null;
          return (
            <>
              {h.excerpt.before}
              <mark>{h.excerpt.match}</mark>
              {h.excerpt.after}
            </>
          );
        }}
      />
      {filters.deep && <DeepResults query={query} filters={filters} />}
      <div className="deep-search">
        <label className="switch">
          <input type="checkbox" checked={!!filters.deep} onChange={(e) => set({ deep: e.target.checked })} data-testid="deep-toggle" /> <span>Deep Search</span>
        </label>
        <span className="muted small">Finds notes by meaning — even without the exact words — including text inside PDFs and images.</span>
      </div>
    </section>
  );
}

// ───────────────────────────── Trash ─────────────────────────────

export function TrashView({ tabId }: { tabId: string }) {
  const repo = useRepo();
  const trash = useLive((r) => r.listTrash(), [], { notes: [], collections: [] });
  return (
    <section className="list-view" data-testid="trash-view">
      <header className="list-header">
        <div>
          <h1>Trash</h1>
          <p className="muted small">Items in Trash are permanently deleted after 30 days.</p>
        </div>
        <div className="list-header-actions">
          <button
            type="button"
            className="btn danger"
            disabled={!trash.notes.length && !trash.collections.length}
            onClick={async () => {
              if (!(await confirmDialog('Empty Trash?', 'Everything in Trash will be permanently deleted.', 'Empty Trash', true))) return;
              await repo.deleteNotesForever(trash.notes.map((n) => n.id));
              await repo.deleteCollectionsForever(trash.collections.map((c) => c.id));
              closeViewsFor('note', trash.notes.map((n) => n.id));
              toast('Trash emptied.');
            }}
          >
            <IconTrash /> Empty Trash
          </button>
        </div>
      </header>
      {trash.collections.length > 0 && (
        <div className="trash-cols">
          <h2 className="section-label">Collections</h2>
          {trash.collections.map((c) => (
            <div key={c.id} className="note-row">
              <div className="row-main">
                <div className="row-title">
                  <IconCollections size={14} /> {c.name}
                </div>
              </div>
              <div className="row-meta">
                <button type="button" className="btn small" onClick={() => void repo.restoreCollections([c.id])}>
                  <IconRestore /> Restore
                </button>
                <button
                  type="button"
                  className="btn small danger"
                  onClick={async () => {
                    if (await confirmDialog('Delete forever?', `“${c.name}” will be permanently deleted. Its notes stay.`, 'Delete forever', true))
                      await repo.deleteCollectionsForever([c.id]);
                  }}
                >
                  Delete forever
                </button>
              </div>
            </div>
          ))}
          <h2 className="section-label">Notes</h2>
        </div>
      )}
      <NotesList notes={trash.notes} tabId={tabId} mode="trash" emptyText="Trash is empty." />
    </section>
  );
}

// ───────────────────────────── Imported batch ─────────────────────────────

export function ImportedView({ noteIds, label, tabId }: { noteIds: string[]; label: string; tabId: string }) {
  const notes = useLive((r) => r.listNotes({ ids: noteIds, sort: 'title' }), [noteIds.join()], []);
  return (
    <section className="list-view">
      <header className="list-header">
        <div>
          <h1>{label}</h1>
          <p className="muted small">Select notes to organize them into collections or move them to Trash.</p>
        </div>
      </header>
      <NotesList notes={notes} tabId={tabId} emptyText="These notes are no longer here." />
    </section>
  );
}

// ───────────────────────────── Templates ─────────────────────────────

export function TemplatesView() {
  const repo = useRepo();
  const templates = useLive((r) => r.listTemplates(), [], []);
  return (
    <section className="list-view" data-testid="templates-view">
      <header className="list-header">
        <div>
          <h1>Templates</h1>
          <p className="muted small">
            Reusable note blueprints. Use <code>{'{{date}}'}</code> for today’s date and <code>{'{{name}}'}</code> to be asked for a name.
          </p>
        </div>
        <div className="list-header-actions">
          <button
            type="button"
            className="btn primary"
            onClick={async () => {
              const name = await prompt('New template', 'Template name', { placeholder: 'e.g. Weekly review', confirm: 'Create' });
              if (!name?.trim()) return;
              const t = await repo.createTemplate(name.trim());
              openView({ kind: 'template', id: t.id });
            }}
          >
            <IconPlus /> New template
          </button>
        </div>
      </header>
      <div className="template-grid">
        {templates.map((t) => (
          <button key={t.id} type="button" className="template-card" onClick={(e) => open({ kind: 'template', id: t.id }, e)} data-testid="template-card">
            <IconTemplate />
            <strong>{t.name}</strong>
            <span className="muted small">Edited {formatWhen(t.updated_at)}</span>
          </button>
        ))}
      </div>
    </section>
  );
}

export function TemplateView({ id }: { id: string }) {
  const t = useLiveMaybe((r) => r.getTemplate(id), [id]);
  if (t === undefined) return <div className="view-loading" aria-busy="true" />;
  if (!t) return <div className="empty-state">This template was deleted.</div>;
  return <TemplateBody t={t} />;
}

function TemplateBody({ t }: { t: Template }) {
  const repo = useRepo();
  const id = t.id;
  const cols = useLive((r) => r.listCollections(), [], []);
  const [name, setName] = useState<string | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [initial] = useState<JSONContent>(t.content_json);
  return (
    <article className="note-view">
      <header className="view-toolbar">
        <div className="crumbs">
          <button type="button" className="crumb" onClick={() => openView({ kind: 'templates' })}>
            <IconTemplate size={13} /> Templates
          </button>
        </div>
        <div className="toolbar-actions">
          <button
            type="button"
            className="btn ghost"
            onClick={async () => {
              const { resolveTemplate } = await import('@/lib/actions');
              const res = await resolveTemplate(id);
              if (!res) return;
              const nid = await createNote({ title: res.name, content: res.content, inCollection: false });
              for (const cid of res.collectionIds) await repo.addToCollection([nid], cid);
            }}
          >
            <IconNewNote /> New note from template
          </button>
          <button
            type="button"
            className="icon-btn"
            aria-label="Delete template"
            onClick={async () => {
              if (await confirmDialog('Delete template?', `“${t.name}” will be deleted.`, 'Delete', true)) {
                await repo.deleteTemplate(id);
                openView({ kind: 'templates' }, { replace: true });
              }
            }}
          >
            <IconTrash />
          </button>
        </div>
      </header>
      <div className="note-scroll">
        <div className="note-column">
          <input
            className="note-title"
            aria-label="Template name"
            value={name ?? t.name}
            onChange={(e) => setName(e.target.value)}
            onBlur={() => {
              if (name !== null && name.trim()) void repo.updateTemplate(id, { name: name.trim() });
              setName(null);
            }}
          />
          <p className="muted small">
            Variables: <code>{'{{date}}'}</code> → today’s date, <code>{'{{name}}'}</code> → asks for a name when used.
          </p>
          <div className="chip-row">
            <span className="muted small">Collections:</span>
            {cols.map((c) => {
              const on = t.collection_ids.includes(c.id);
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`chip${on ? ' on' : ' add'}`}
                  aria-pressed={on}
                  onClick={() =>
                    void repo.updateTemplate(id, {
                      collection_ids: on ? t.collection_ids.filter((x) => x !== c.id) : [...t.collection_ids, c.id],
                    })
                  }
                >
                  #{c.name}
                </button>
              );
            })}
            {!cols.length && <span className="muted small">Create collections to associate this template with them.</span>}
          </div>
          {(
            <KeptEditor
              key={id}
              noteId={null}
              initial={initial}
              placeholder="Write the template. Use {{date}} and {{name}} for variables."
              onChange={(doc) => {
                if (timer.current) clearTimeout(timer.current);
                timer.current = setTimeout(() => void repo.updateTemplate(id, { content_json: doc }), 300);
              }}
            />
          )}
        </div>
      </div>
    </article>
  );
}

// ───────────────────────────── Imports & export ─────────────────────────────

export function ImportsView() {
  const drop = useDropImport();
  const [, force] = useState(0);
  useEffect(() => onImport(() => force((x) => x + 1)), []);
  const input = useRef<HTMLInputElement>(null);
  const last = lastImport;
  return (
    <section className="list-view" data-testid="imports-view">
      <header className="list-header">
        <div>
          <h1>Imports</h1>
          <p className="muted small">Bring in Markdown (.md), plain text (.txt) or a Mem export ZIP. Up to about 1,000 files at a time.</p>
        </div>
      </header>
      <div className={`dropzone${drop.over ? ' over' : ''}`} {...drop.props}>
        <IconUpload size={28} />
        <p>
          <strong>Drop files here</strong>
        </p>
        <p className="muted small">Mem exports keep notes, collections, attachments, dates and transcripts.</p>
        <button type="button" className="btn" onClick={() => input.current?.click()}>
          Choose files…
        </button>
        <input
          ref={input}
          type="file"
          multiple
          accept=".md,.markdown,.txt,.zip,text/markdown,text/plain,application/zip"
          hidden
          data-testid="import-input"
          onChange={(e) => {
            void importAndReport([...(e.target.files ?? [])]);
            e.target.value = '';
          }}
        />
      </div>
      {last && (
        <div className="import-result" data-testid="import-result">
          <button type="button" className="link-btn" onClick={() => openView({ kind: 'imported', noteIds: last.noteIds, label: last.label })}>
            {last.label} →
          </button>
          {last.collectionIds.length > 0 && <span className="muted small"> · {last.collectionIds.length} collections</span>}
          {last.attachmentCount > 0 && <span className="muted small"> · {last.attachmentCount} attachments</span>}
          {last.skipped.length > 0 && <p className="muted small">Not imported (import them in another batch or they aren’t supported): {last.skipped.slice(0, 10).join(', ')}</p>}
          {last.report && (
            <details>
              <summary>Export report from Mem</summary>
              <pre className="report">{last.report}</pre>
            </details>
          )}
        </div>
      )}
      <h2 className="section-label">Export</h2>
      <p className="muted small">Download everything as a ZIP: notes/, collections/ and attachments/ — readable anywhere, and importable back into Kept.</p>
      <button type="button" className="btn" onClick={() => void exportAll()} data-testid="export-zip">
        <IconDownload /> Download a copy (ZIP)
      </button>
    </section>
  );
}

// ───────────────────────────── Settings ─────────────────────────────

export function SettingsView() {
  const rt = useRuntime();
  return (
    <section className="list-view settings" data-testid="settings-view">
      <header className="list-header">
        <h1>Settings</h1>
      </header>
      <h2 className="section-label">Account & sync</h2>
      <div className="setting-row">
        <div>
          <strong>{rt.mode === 'cloud' ? rt.userEmail ?? 'Signed in' : 'This device only'}</strong>
          <p className="muted small">
            {rt.mode === 'cloud'
              ? 'Notes are stored on this device first and sync to your Supabase project.'
              : 'Sync isn’t set up, so notes stay in this browser. Add your Supabase keys to sync across devices.'}
          </p>
        </div>
        {rt.mode === 'cloud' ? (
          <button type="button" className="btn" onClick={() => void rt.signOut()}>
            Sign out
          </button>
        ) : (
          <button type="button" className="btn" onClick={() => rt.leaveLocalMode()}>
            Set up sync
          </button>
        )}
      </div>
      <div className="setting-row">
        <SyncStatusLine />
        <button type="button" className="btn small" onClick={() => void rt.sync.syncNow()} disabled={rt.mode !== 'cloud'}>
          Sync now
        </button>
      </div>
      <h2 className="section-label">AI</h2>
      <AiSettings />
      <h2 className="section-label">Your data</h2>
      <div className="setting-row">
        <div>
          <strong>Import & export</strong>
          <p className="muted small">Import Markdown or a Mem export ZIP; download everything as a ZIP.</p>
        </div>
        <button type="button" className="btn" onClick={() => openView({ kind: 'imports' })}>
          Open Imports
        </button>
      </div>
    </section>
  );
}

// ───────────────────────────── Deep Search results ─────────────────────────────

function DeepResults({ query, filters }: { query: string; filters: SearchFilters }) {
  const rt = useRuntime();
  const [hits, setHits] = useState<SemanticHit[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    const t = setTimeout(async () => {
      if (!query.trim()) {
        if (alive) setHits([]);
        return;
      }
      if (!rt.ai.available) {
        if (alive) setError(rt.ai.message);
        return;
      }
      try {
        const r = await deepSearch(rt.repo, rt.ai, rt.vectors, query, { collectionId: filters.collectionId, from: filters.from, to: filters.to, limit: 12, perNote: 2 });
        if (alive) {
          setHits(r);
          setError(null);
        }
      } catch (e) {
        if (alive) setError(e instanceof Error ? e.message : String(e));
      }
    }, 450);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [query, filters.collectionId, filters.from, filters.to, rt]);
  return (
    <section className="deep-results" data-testid="deep-results">
      <h2 className="section-label">Deep Search matches</h2>
      {error ? (
        <div className="ai-error" role="alert">
          <p>{error}</p>
        </div>
      ) : hits === null ? (
        <div className="ai-working">
          <span className="spinner" aria-hidden="true" /> Searching by meaning…
        </div>
      ) : hits.length === 0 ? (
        <p className="muted small">No matches by meaning{query.trim() ? '' : ' — type what you’re looking for'}.</p>
      ) : (
        <div className="deep-grid">
          {hits.map((h) => (
            <DeepCard key={h.chunk.id} hit={h} />
          ))}
        </div>
      )}
    </section>
  );
}

function DeepCard({ hit }: { hit: SemanticHit }) {
  const [thumb, setThumb] = useState<string | null>(null);
  const a = hit.attachment;
  useEffect(() => {
    if (a?.kind !== 'image') return;
    let alive = true;
    void import('./editor/nodeViews').then(({ attachmentUrl }) => attachmentUrl(a.id).then((u) => alive && setThumb(u)));
    return () => {
      alive = false;
    };
  }, [a?.id, a?.kind]);
  const preview = hit.chunk.text.split('\n').slice(1).join(' ').slice(0, 220) || hit.chunk.text.slice(0, 220);
  return (
    <button
      type="button"
      className="deep-card"
      data-testid="deep-card"
      onClick={(e) => (a ? openDialog({ kind: 'lightbox', attachmentId: a.id, page: hit.chunk.page }) : open({ kind: 'note', id: hit.note.id }, e))}
    >
      <span className="deep-title">
        {a ? (a.kind === 'pdf' ? '📄' : '🖼') : <IconNewNote size={13} />} {a ? a.name : hit.note.title || 'Untitled'}
        {hit.chunk.page ? <span className="pill">p. {hit.chunk.page}</span> : null}
      </span>
      {a && <span className="muted small">in “{hit.note.title || 'Untitled'}”</span>}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {thumb && <img src={thumb} alt="" className="deep-thumb" />}
      <span className="deep-snippet">{preview}</span>
    </button>
  );
}

// ───────────────────────────── Settings → AI ─────────────────────────────

function AiSettings() {
  const rt = useRuntime();
  const repo = useRepo();
  const [status, setStatus] = useState(rt.indexer.status);
  useEffect(() => rt.indexer.subscribe(setStatus), [rt.indexer]);
  const about = useLiveMaybe((r) => r.getAboutMe(), []);
  const chunks = useLive((r) => r.db.chunks.filter((c) => !c.deleted).count(), [status.state, status.pending], 0);
  const [draft, setDraft] = useState<string | null>(null);
  const value = draft ?? about?.content_md ?? '';
  return (
    <>
      <div className="setting-row" data-testid="ai-settings">
        <div>
          <strong>{rt.ai.available ? 'Connected to the Vercel AI Gateway' : 'Not set up'}</strong>
          <p className="muted small">
            {rt.ai.available
              ? `Chat: ${MODELS.chat} · Clean Up & Auto-organize: ${MODELS.text} · Search: ${MODELS.embedding}. Pick stronger chat models in Chat (they need AI Gateway credit).`
              : rt.ai.message}
          </p>
        </div>
      </div>
      <div className="setting-row">
        <div>
          <strong>Search index</strong>
          <p className="muted small" data-testid="index-status">
            {chunks} passages indexed
            {status.pending ? ` · ${status.pending} notes or files waiting` : ''}
            {status.message ? ` · ${status.message}` : ''}
          </p>
        </div>
        <button type="button" className="btn small" disabled={!rt.ai.available} onClick={() => void rt.indexer.runOnce()}>
          Index now
        </button>
      </div>
      <div className="setting-row column">
        <div>
          <strong>About me</strong>
          <p className="muted small">
            Context Kept uses in every chat — goals, projects, people, preferences. Tip: ask another AI assistant for a summary of what it knows about you, review it, and paste it here.
          </p>
        </div>
        <textarea
          className="about-me"
          rows={6}
          value={value}
          placeholder={'Goals:\n- …\nProjects:\n- …\nPeople & organizations:\n- …\nPreferences:\n- …'}
          aria-label="About me"
          data-testid="about-me"
          onChange={(e) => setDraft(e.target.value)}
        />
        <div>
          <button
            type="button"
            className="btn small primary"
            disabled={draft === null}
            onClick={async () => {
              await repo.setAboutMe(draft ?? '');
              setDraft(null);
              toast('Saved. Chat will use this as context.');
            }}
          >
            Save
          </button>
          {about && (
            <button type="button" className="btn small ghost" onClick={() => openView({ kind: 'note', id: about.id })}>
              Open as note
            </button>
          )}
        </div>
      </div>
    </>
  );
}
