'use client';
/** User-level operations shared by buttons, menus and keyboard shortcuts. */
import type { JSONContent } from '@tiptap/core';
import { runtime } from './runtime';
import { activeView, closeViewsFor, getWorkspace, openInOtherPane, openView, type View } from '@/state/workspace';
import { openDialog, pickTemplate, prompt, toast } from '@/state/ui';
import { fillTemplate, templateNeedsName } from './templates';
import { fromMarkdown } from './content';
import { downloadBlob, exportLibrary, importFiles } from './importExport';
import type { PinKind } from './repo/NotesRepository';

export function open(view: View, e?: { metaKey?: boolean; ctrlKey?: boolean } | null): void {
  if (e && (e.metaKey || e.ctrlKey)) openInOtherPane(view);
  else openView(view);
}

/** Collection whose page is showing in the active pane, if any. */
function currentCollectionId(): string | undefined {
  const v = activeView();
  return v.kind === 'collection' ? v.id : undefined;
}

/** New note in the last-clicked pane (inside the open collection, if one is showing). */
export async function createNote(init: { title?: string; content?: JSONContent; inCollection?: boolean } = {}): Promise<string> {
  const { repo } = runtime();
  const cid = init.inCollection === false ? undefined : currentCollectionId();
  const note = await repo.createNote({
    title: init.title ?? '',
    content_json: init.content,
    collectionIds: cid ? [cid] : [],
    versionReason: init.content ? 'edit' : undefined,
  });
  openView({ kind: 'note', id: note.id });
  return note.id;
}

export async function createNoteFromText(text: string): Promise<string | null> {
  const clean = text.replace(/\r\n?/g, '\n').trim();
  if (!clean) return null;
  const lines = clean.split('\n');
  const first = lines[0].replace(/^#+\s*/, '').trim();
  const title = first.length > 120 ? first.slice(0, 117) + '…' : first;
  const rest = lines.slice(1).join('\n').trim();
  const id = await createNote({ title, content: fromMarkdown(rest || (first.length > 120 ? clean : '')) });
  toast('Created a note from your clipboard.');
  return id;
}

export async function trashNotes(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { repo } = runtime();
  await repo.trashNotes(ids);
  closeViewsFor('note', ids);
  toast(ids.length === 1 ? 'Moved to Trash.' : `Moved ${ids.length} notes to Trash.`, {
    action: { label: 'Undo', run: () => void repo.restoreNotes(ids) },
  });
}

export async function trashCollections(ids: string[]): Promise<void> {
  if (!ids.length) return;
  const { repo } = runtime();
  await repo.trashCollections(ids);
  closeViewsFor('collection', ids);
  toast(ids.length === 1 ? 'Collection moved to Trash.' : `Moved ${ids.length} collections to Trash.`, {
    action: { label: 'Undo', run: () => void repo.restoreCollections(ids) },
  });
}

export async function togglePin(kind: PinKind, id: string): Promise<void> {
  const { repo } = runtime();
  const row = kind === 'note' ? await repo.getNote(id) : await repo.getCollection(id);
  if (!row) return;
  const pinned = !row.pinned_at;
  await repo.setPinned(kind, id, pinned);
  toast(pinned ? 'Pinned to the sidebar.' : 'Unpinned.');
}

export function noteLink(id: string): string {
  return `${window.location.origin}/?note=${id}`;
}

export async function copyNoteLink(id: string): Promise<void> {
  const link = noteLink(id);
  try {
    await navigator.clipboard.writeText(link);
    toast('Link copied.');
  } catch {
    toast(`Copy this link: ${link}`, { ms: 9000 });
  }
}

export function organize(noteIds: string[]): void {
  if (noteIds.length) openDialog({ kind: 'organize', noteIds });
}

/** Resolve a template's variables ({{date}}, {{name}}) and return its content. */
export async function resolveTemplate(templateId: string): Promise<{ content: JSONContent; collectionIds: string[]; name: string } | null> {
  const { repo } = runtime();
  const t = await repo.getTemplate(templateId);
  if (!t) return null;
  let name: string | undefined;
  if (templateNeedsName(t.content_json)) {
    const v = await prompt(`Use “${t.name}”`, 'This template asks for a name', { placeholder: 'e.g. Alex Rivera', confirm: 'Insert' });
    if (v === null) return null;
    name = v;
  }
  return { content: fillTemplate(t.content_json, { name }), collectionIds: t.collection_ids, name: t.name };
}

/** "Start with template" on an empty note: fill it, add the template's collections. */
export async function startNoteWithTemplate(noteId: string, templateId?: string): Promise<JSONContent | null> {
  const id = templateId ?? (await pickTemplate());
  if (!id) return null;
  const resolved = await resolveTemplate(id);
  if (!resolved) return null;
  const { repo } = runtime();
  const note = await repo.getNote(noteId);
  if (!note) return null;
  await repo.updateNote(noteId, { content_json: resolved.content, title: note.title || resolved.name });
  for (const cid of resolved.collectionIds) await repo.addToCollection([noteId], cid);
  return resolved.content;
}

export async function importAndReport(files: File[]): Promise<void> {
  if (!files.length) return;
  const { repo } = runtime();
  toast(`Importing ${files.length} file${files.length === 1 ? '' : 's'}…`, { ms: 2500 });
  try {
    const res = await importFiles(repo, files);
    const n = res.noteIds.length;
    const label = `Imported ${n} note${n === 1 ? '' : 's'}`;
    const extra = res.skipped.length ? ` (${res.skipped.length} skipped — import them in another batch)` : '';
    toast(`${label}${extra}.`, {
      ms: 12000,
      action: n ? { label: 'View', run: () => openView({ kind: 'imported', noteIds: res.noteIds, label }) } : undefined,
    });
    if (res.report) toast('Your export included a report of items that could not be exported — see Imports.', { ms: 9000 });
    lastImport = { ...res, label };
    importListeners.forEach((l) => l());
  } catch (e) {
    toast(`Import failed: ${e instanceof Error ? e.message : String(e)}`, { tone: 'error', ms: 9000 });
  }
}

export let lastImport: (Awaited<ReturnType<typeof importFiles>> & { label: string }) | null = null;
const importListeners = new Set<() => void>();
export function onImport(fn: () => void): () => void {
  importListeners.add(fn);
  return () => importListeners.delete(fn);
}

export async function exportAll(): Promise<void> {
  const { repo } = runtime();
  toast('Preparing your ZIP…', { ms: 2000 });
  const blob = await exportLibrary(repo);
  const date = new Date().toISOString().slice(0, 10);
  downloadBlob(blob, `kept-export-${date}.zip`);
}

export async function openPinned(n: number): Promise<void> {
  const pins = await runtime().repo.listPinned();
  const p = pins[n - 1];
  if (p) openView(p.kind === 'note' ? { kind: 'note', id: p.id } : { kind: 'collection', id: p.id });
}

export function activePaneIndex(): number {
  return getWorkspace().activePane;
}
