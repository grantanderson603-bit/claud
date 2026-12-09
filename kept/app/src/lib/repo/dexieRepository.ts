import type { JSONContent } from '@tiptap/core';
import { KeptDB, uuid } from './db';
import type {
  ListOptions,
  NewNoteInput,
  NotePatch,
  NotesRepository,
  PinKind,
  PinnedItem,
  TrashContents,
  VoiceSegment,
} from './NotesRepository';
import type {
  Attachment,
  AttachmentKind,
  Collection,
  Note,
  NoteCollection,
  NoteLink,
  NoteVersion,
  SearchFilters,
  SearchHit,
  SortKey,
  SyncTable,
  Template,
  VersionReason,
  VoiceRecording,
  Chat,
  ChatMessage,
  Chunk,
} from '../types';
import {
  EMPTY_DOC,
  attachmentIds,
  docText,
  fromMarkdown,
  mentionedNoteIds,
  taggedCollectionIds,
  toMarkdown,
} from '../content';
import { STARTER_TEMPLATES } from '../templates';

export const TRASH_RETENTION_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;

export function membershipKey(noteId: string, collectionId: string): string {
  return `${noteId}:${collectionId}`;
}
export function linkKey(from: string, to: string): string {
  return `${from}:${to}`;
}

/** Monotonic ISO timestamps so two writes in the same millisecond still order. */
let lastStamp = 0;
export function nowIso(): string {
  let t = Date.now();
  if (t <= lastStamp) t = lastStamp + 1;
  lastStamp = t;
  return new Date(t).toISOString();
}

export function sortNotes(notes: Note[], sort: SortKey = 'updated'): Note[] {
  const copy = [...notes];
  if (sort === 'title') copy.sort((a, b) => (a.title || 'Untitled').localeCompare(b.title || 'Untitled'));
  else if (sort === 'created') copy.sort((a, b) => b.created_at.localeCompare(a.created_at));
  else copy.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  return copy;
}

export class DexieNotesRepository implements NotesRepository {
  readonly db: KeptDB;
  private owner: string | null = null;
  private ownerLabel: string | null = null;

  constructor(db: KeptDB | string = 'kept') {
    this.db = typeof db === 'string' ? new KeptDB(db) : db;
  }

  get ownerId(): string | null {
    return this.owner;
  }

  async setOwner(ownerId: string | null, label: string | null = null): Promise<void> {
    this.owner = ownerId;
    this.ownerLabel = label;
    if (!ownerId) return;
    // Claim rows created before signing in, so they sync to this account.
    const tables = ['notes', 'note_versions', 'collections', 'note_collections', 'note_links', 'attachments', 'templates'] as const;
    await this.db.transaction('rw', [...tables.map((t) => this.db[t]), this.db.outbox], async () => {
      for (const t of tables) {
        const table = this.db[t] as unknown as import('dexie').Table<{ owner_id: string | null }, unknown>;
        const rows = await table.filter((r) => r.owner_id == null).toArray();
        for (const r of rows) {
          r.owner_id = ownerId;
          await table.put(r);
          await this.queue(t, keyOf(t, r as unknown as Record<string, unknown>));
        }
      }
    });
  }

  /** Record that a row changed locally and must be pushed. */
  async queue(table: SyncTable, key: string): Promise<void> {
    await this.db.outbox.add({ table, key, at: nowIso() });
  }

  // ───────────────────────────── Notes ─────────────────────────────

  async createNote(input: NewNoteInput = {}): Promise<Note> {
    const ts = nowIso();
    const content = input.content_json ?? structuredClone(EMPTY_DOC);
    const note: Note = {
      id: input.id ?? uuid(),
      owner_id: this.owner,
      title: input.title ?? '',
      content_json: content,
      content_md: toMarkdown(content),
      created_at: input.created_at ?? input.updated_at ?? ts,
      updated_at: input.updated_at ?? ts,
      trashed_at: null,
      pinned_at: null,
      pin_order: null,
      source: input.source ?? 'typed',
      source_meta: input.source_meta ?? {},
    };
    await this.db.transaction('rw', [this.db.notes, this.db.outbox, this.db.note_collections, this.db.note_links, this.db.note_versions, this.db.collections], async () => {
      await this.db.notes.add(note);
      await this.queue('notes', note.id);
      for (const cid of new Set([...(input.collectionIds ?? []), ...taggedCollectionIds(content)])) {
        await this.addMembership(note.id, cid);
      }
      await this.syncLinks(note.id, content);
      if (input.versionReason) await this.snapshot(note, input.versionReason);
    });
    return note;
  }

  async getNote(id: string): Promise<Note | undefined> {
    return this.db.notes.get(id);
  }

  async updateNote(id: string, patch: NotePatch): Promise<Note> {
    let updated: Note | undefined;
    await this.db.transaction('rw', [this.db.notes, this.db.outbox, this.db.note_collections, this.db.note_links, this.db.collections], async () => {
      const note = await this.db.notes.get(id);
      if (!note) throw new Error(`Note ${id} not found`);
      const next: Note = { ...note };
      if (patch.title !== undefined) next.title = patch.title;
      if (patch.content_json !== undefined) {
        next.content_json = patch.content_json;
        next.content_md = toMarkdown(patch.content_json);
      }
      if (next.title === note.title && JSON.stringify(next.content_json) === JSON.stringify(note.content_json)) {
        updated = note;
        return;
      }
      next.updated_at = nowIso();
      await this.db.notes.put(next);
      await this.queue('notes', id);
      if (patch.content_json !== undefined) {
        for (const cid of taggedCollectionIds(patch.content_json)) await this.addMembership(id, cid);
        await this.syncLinks(id, patch.content_json);
      }
      updated = next;
    });
    return updated!;
  }

  async listNotes(opts: ListOptions = {}): Promise<Note[]> {
    let notes: Note[];
    if (opts.ids) {
      const got = await this.db.notes.bulkGet(opts.ids);
      notes = got.filter((n): n is Note => !!n);
    } else if (opts.collectionId) {
      const rows = await this.db.note_collections.where('collection_id').equals(opts.collectionId).toArray();
      const got = await this.db.notes.bulkGet(rows.filter((r) => !r.deleted).map((r) => r.note_id));
      notes = got.filter((n): n is Note => !!n);
    } else {
      notes = await this.db.notes.toArray();
    }
    notes = notes.filter((n) => !n.trashed_at);
    return opts.ids && !opts.sort ? notes : sortNotes(notes, opts.sort);
  }

  async trashNotes(ids: string[]): Promise<void> {
    const ts = nowIso();
    await this.db.transaction('rw', [this.db.notes, this.db.outbox], async () => {
      for (const id of ids) {
        const n = await this.db.notes.get(id);
        if (!n || n.trashed_at) continue;
        await this.db.notes.put({ ...n, trashed_at: ts, updated_at: ts });
        await this.queue('notes', id);
      }
    });
  }

  async restoreNotes(ids: string[]): Promise<void> {
    const ts = nowIso();
    await this.db.transaction('rw', [this.db.notes, this.db.outbox], async () => {
      for (const id of ids) {
        const n = await this.db.notes.get(id);
        if (!n) continue;
        await this.db.notes.put({ ...n, trashed_at: null, updated_at: ts });
        await this.queue('notes', id);
      }
    });
  }

  async deleteNotesForever(ids: string[]): Promise<void> {
    const d = this.db;
    await d.transaction('rw', [d.notes, d.note_versions, d.note_collections, d.note_links, d.attachments, d.blobs, d.voice_recordings, d.chunks, d.tombstones, d.outbox], async () => {
      for (const id of ids) {
        await d.note_versions.where('note_id').equals(id).delete();
        await d.note_collections.where('note_id').equals(id).delete();
        await d.note_links.where('from_note').equals(id).delete();
        await d.note_links.where('to_note').equals(id).delete();
        const atts = await d.attachments.where('note_id').equals(id).toArray();
        await d.blobs.bulkDelete(atts.map((a) => a.id));
        await d.attachments.bulkDelete(atts.map((a) => a.id));
        await d.voice_recordings.where('note_id').equals(id).delete();
        await d.chunks.where('note_id').equals(id).delete();
        await d.notes.delete(id);
        await this.tombstone('notes', id);
      }
    });
  }

  async listTrash(): Promise<TrashContents> {
    const notes = (await this.db.notes.filter((n) => !!n.trashed_at).toArray()).sort((a, b) =>
      (b.trashed_at ?? '').localeCompare(a.trashed_at ?? ''),
    );
    const collections = (await this.db.collections.filter((c) => !!c.trashed_at).toArray()).sort((a, b) =>
      (b.trashed_at ?? '').localeCompare(a.trashed_at ?? ''),
    );
    return { notes, collections };
  }

  async purgeExpiredTrash(now: Date = new Date()): Promise<number> {
    const cutoff = new Date(now.getTime() - TRASH_RETENTION_DAYS * DAY).toISOString();
    const notes = await this.db.notes.filter((n) => !!n.trashed_at && n.trashed_at <= cutoff).toArray();
    const cols = await this.db.collections.filter((c) => !!c.trashed_at && c.trashed_at <= cutoff).toArray();
    if (notes.length) await this.deleteNotesForever(notes.map((n) => n.id));
    if (cols.length) await this.deleteCollectionsForever(cols.map((c) => c.id));
    return notes.length + cols.length;
  }

  // ───────────────────────────── Versions ─────────────────────────────

  private async snapshot(note: Note, reason: VersionReason): Promise<NoteVersion> {
    const ts = nowIso();
    const v: NoteVersion = {
      id: uuid(),
      note_id: note.id,
      owner_id: this.owner,
      content_json: note.content_json,
      content_md: note.content_md,
      title: note.title,
      author_id: this.owner,
      author_label: this.ownerLabel,
      created_at: ts,
      updated_at: ts,
      reason,
    };
    await this.db.note_versions.add(v);
    await this.queue('note_versions', v.id);
    return v;
  }

  async recordVersion(noteId: string, reason: VersionReason): Promise<NoteVersion | null> {
    let created: NoteVersion | null = null;
    await this.db.transaction('rw', [this.db.notes, this.db.note_versions, this.db.outbox], async () => {
      const note = await this.db.notes.get(noteId);
      if (!note) return;
      const latest = (await this.db.note_versions.where('note_id').equals(noteId).sortBy('created_at')).at(-1);
      const empty = !note.title.trim() && !docText(note.content_json).trim();
      if (!latest && empty) return; // fresh empty notes have no history
      if (latest && latest.title === note.title && latest.content_md === note.content_md && reason === 'edit') return;
      created = await this.snapshot(note, reason);
    });
    return created;
  }

  async listVersions(noteId: string): Promise<NoteVersion[]> {
    const rows = await this.db.note_versions.where('note_id').equals(noteId).toArray();
    return rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
  }

  async restoreVersion(noteId: string, versionId: string): Promise<Note> {
    const version = await this.db.note_versions.get(versionId);
    if (!version || version.note_id !== noteId) throw new Error('Version not found');
    // Keep the current state in history before replacing it.
    await this.recordVersion(noteId, 'edit');
    const note = await this.updateNote(noteId, { title: version.title, content_json: version.content_json });
    await this.recordVersion(noteId, 'restore');
    return note;
  }

  // ───────────────────────────── Collections ─────────────────────────────

  async createCollection(name: string, description = ''): Promise<Collection> {
    const ts = nowIso();
    const c: Collection = {
      id: uuid(),
      owner_id: this.owner,
      name: name.trim() || 'Untitled collection',
      description,
      created_at: ts,
      updated_at: ts,
      pinned_at: null,
      pin_order: null,
      trashed_at: null,
    };
    await this.db.transaction('rw', [this.db.collections, this.db.outbox], async () => {
      await this.db.collections.add(c);
      await this.queue('collections', c.id);
    });
    return c;
  }

  async getCollection(id: string): Promise<Collection | undefined> {
    return this.db.collections.get(id);
  }

  async findCollectionByName(name: string): Promise<Collection | undefined> {
    const key = name.trim().toLowerCase();
    return this.db.collections.filter((c) => !c.trashed_at && c.name.toLowerCase() === key).first();
  }

  async updateCollection(id: string, patch: { name?: string; description?: string }): Promise<Collection> {
    let out: Collection | undefined;
    await this.db.transaction('rw', [this.db.collections, this.db.outbox], async () => {
      const c = await this.db.collections.get(id);
      if (!c) throw new Error('Collection not found');
      out = { ...c, ...patch, updated_at: nowIso() };
      await this.db.collections.put(out);
      await this.queue('collections', id);
    });
    return out!;
  }

  async listCollections(sort: SortKey = 'title'): Promise<Collection[]> {
    const cols = await this.db.collections.filter((c) => !c.trashed_at).toArray();
    if (sort === 'title') cols.sort((a, b) => a.name.localeCompare(b.name));
    else if (sort === 'created') cols.sort((a, b) => b.created_at.localeCompare(a.created_at));
    else cols.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
    return cols;
  }

  async trashCollections(ids: string[]): Promise<void> {
    const ts = nowIso();
    await this.db.transaction('rw', [this.db.collections, this.db.outbox], async () => {
      for (const id of ids) {
        const c = await this.db.collections.get(id);
        if (!c) continue;
        await this.db.collections.put({ ...c, trashed_at: ts, updated_at: ts });
        await this.queue('collections', id);
      }
    });
  }

  async restoreCollections(ids: string[]): Promise<void> {
    const ts = nowIso();
    await this.db.transaction('rw', [this.db.collections, this.db.outbox], async () => {
      for (const id of ids) {
        const c = await this.db.collections.get(id);
        if (!c) continue;
        await this.db.collections.put({ ...c, trashed_at: null, updated_at: ts });
        await this.queue('collections', id);
      }
    });
  }

  async deleteCollectionsForever(ids: string[]): Promise<void> {
    const d = this.db;
    await d.transaction('rw', [d.collections, d.note_collections, d.tombstones, d.outbox], async () => {
      for (const id of ids) {
        await d.note_collections.where('collection_id').equals(id).delete();
        await d.collections.delete(id);
        await this.tombstone('collections', id);
      }
    });
  }

  private async addMembership(noteId: string, collectionId: string): Promise<void> {
    const existing = await this.db.note_collections.get([noteId, collectionId]);
    if (existing && !existing.deleted) return;
    const ts = nowIso();
    const row: NoteCollection = {
      note_id: noteId,
      collection_id: collectionId,
      owner_id: this.owner,
      created_at: existing?.created_at ?? ts,
      updated_at: ts,
      deleted: false,
    };
    await this.db.note_collections.put(row);
    await this.queue('note_collections', membershipKey(noteId, collectionId));
  }

  async addToCollection(noteIds: string[], collectionId: string): Promise<void> {
    await this.db.transaction('rw', [this.db.note_collections, this.db.outbox], async () => {
      for (const id of noteIds) await this.addMembership(id, collectionId);
    });
  }

  async removeFromCollection(noteIds: string[], collectionId: string): Promise<void> {
    await this.db.transaction('rw', [this.db.note_collections, this.db.outbox], async () => {
      for (const id of noteIds) {
        const row = await this.db.note_collections.get([id, collectionId]);
        if (!row || row.deleted) continue;
        await this.db.note_collections.put({ ...row, deleted: true, updated_at: nowIso() });
        await this.queue('note_collections', membershipKey(id, collectionId));
      }
    });
  }

  async collectionsForNote(noteId: string): Promise<Collection[]> {
    const rows = await this.db.note_collections.where('note_id').equals(noteId).toArray();
    const cols = await this.db.collections.bulkGet(rows.filter((r) => !r.deleted).map((r) => r.collection_id));
    return cols.filter((c): c is Collection => !!c && !c.trashed_at).sort((a, b) => a.name.localeCompare(b.name));
  }

  async noteCountByCollection(): Promise<Record<string, number>> {
    const live = new Set((await this.db.notes.filter((n) => !n.trashed_at).primaryKeys()) as string[]);
    const counts: Record<string, number> = {};
    await this.db.note_collections.each((r) => {
      if (!r.deleted && live.has(r.note_id)) counts[r.collection_id] = (counts[r.collection_id] ?? 0) + 1;
    });
    return counts;
  }

  // ───────────────────────────── Links ─────────────────────────────

  private async syncLinks(noteId: string, doc: JSONContent): Promise<void> {
    const want = new Set(mentionedNoteIds(doc).filter((id) => id !== noteId));
    const have = await this.db.note_links.where('from_note').equals(noteId).toArray();
    const ts = nowIso();
    for (const row of have) {
      const keep = want.has(row.to_note);
      if (keep && row.deleted) {
        await this.db.note_links.put({ ...row, deleted: false, updated_at: ts });
        await this.queue('note_links', linkKey(noteId, row.to_note));
      } else if (!keep && !row.deleted) {
        await this.db.note_links.put({ ...row, deleted: true, updated_at: ts });
        await this.queue('note_links', linkKey(noteId, row.to_note));
      }
      want.delete(row.to_note);
    }
    for (const to of want) {
      const link: NoteLink = { from_note: noteId, to_note: to, owner_id: this.owner, updated_at: ts, deleted: false };
      await this.db.note_links.put(link);
      await this.queue('note_links', linkKey(noteId, to));
    }
  }

  async backlinks(noteId: string): Promise<Note[]> {
    const rows = await this.db.note_links.where('to_note').equals(noteId).toArray();
    const notes = await this.db.notes.bulkGet(rows.filter((r) => !r.deleted).map((r) => r.from_note));
    return notes.filter((n): n is Note => !!n && !n.trashed_at);
  }

  async linksFrom(noteId: string): Promise<string[]> {
    const rows = await this.db.note_links.where('from_note').equals(noteId).toArray();
    return rows.filter((r) => !r.deleted).map((r) => r.to_note);
  }

  // ───────────────────────────── Pins ─────────────────────────────

  async setPinned(kind: PinKind, id: string, pinned: boolean): Promise<void> {
    const ts = nowIso();
    const pins = await this.listPinned();
    const order = pins.length ? Math.max(...pins.map((p) => p.pin_order)) + 1 : 0;
    if (kind === 'note') {
      await this.db.transaction('rw', [this.db.notes, this.db.outbox], async () => {
        const n = await this.db.notes.get(id);
        if (!n || !!n.pinned_at === pinned) return;
        await this.db.notes.put({ ...n, pinned_at: pinned ? ts : null, pin_order: pinned ? order : null, updated_at: ts });
        await this.queue('notes', id);
      });
    } else {
      await this.db.transaction('rw', [this.db.collections, this.db.outbox], async () => {
        const c = await this.db.collections.get(id);
        if (!c || !!c.pinned_at === pinned) return;
        await this.db.collections.put({ ...c, pinned_at: pinned ? ts : null, pin_order: pinned ? order : null, updated_at: ts });
        await this.queue('collections', id);
      });
    }
  }

  async listPinned(): Promise<PinnedItem[]> {
    const notes = await this.db.notes.filter((n) => !!n.pinned_at && !n.trashed_at).toArray();
    const cols = await this.db.collections.filter((c) => !!c.pinned_at && !c.trashed_at).toArray();
    const items: PinnedItem[] = [
      ...notes.map((n) => ({ kind: 'note' as const, id: n.id, title: n.title || 'Untitled', pin_order: n.pin_order ?? 0 })),
      ...cols.map((c) => ({ kind: 'collection' as const, id: c.id, title: c.name, pin_order: c.pin_order ?? 0 })),
    ];
    return items.sort((a, b) => a.pin_order - b.pin_order || a.title.localeCompare(b.title));
  }

  async reorderPinned(order: { kind: PinKind; id: string }[]): Promise<void> {
    const ts = nowIso();
    await this.db.transaction('rw', [this.db.notes, this.db.collections, this.db.outbox], async () => {
      for (let i = 0; i < order.length; i++) {
        const { kind, id } = order[i];
        if (kind === 'note') {
          const n = await this.db.notes.get(id);
          if (n && n.pin_order !== i) {
            await this.db.notes.put({ ...n, pin_order: i, updated_at: ts });
            await this.queue('notes', id);
          }
        } else {
          const c = await this.db.collections.get(id);
          if (c && c.pin_order !== i) {
            await this.db.collections.put({ ...c, pin_order: i, updated_at: ts });
            await this.queue('collections', id);
          }
        }
      }
    });
  }

  // ───────────────────────────── Templates ─────────────────────────────

  async ensureStarterTemplates(): Promise<void> {
    const seeded = await this.db.meta.get('starterTemplates');
    if (seeded) return;
    await this.db.meta.put({ key: 'starterTemplates', value: true });
    for (const t of STARTER_TEMPLATES) await this.createTemplate(t.name, fromMarkdown(t.markdown));
  }

  async listTemplates(): Promise<Template[]> {
    const rows = await this.db.templates.filter((t) => !t.deleted).toArray();
    return rows.sort((a, b) => a.name.localeCompare(b.name));
  }

  async getTemplate(id: string): Promise<Template | undefined> {
    const t = await this.db.templates.get(id);
    return t && !t.deleted ? t : undefined;
  }

  async createTemplate(name: string, content: JSONContent = structuredClone(EMPTY_DOC)): Promise<Template> {
    const ts = nowIso();
    const t: Template = {
      id: uuid(),
      owner_id: this.owner,
      name,
      content_json: content,
      collection_ids: [],
      shared_with: [],
      created_at: ts,
      updated_at: ts,
      deleted: false,
    };
    await this.db.transaction('rw', [this.db.templates, this.db.outbox], async () => {
      await this.db.templates.add(t);
      await this.queue('templates', t.id);
    });
    return t;
  }

  async updateTemplate(
    id: string,
    patch: { name?: string; content_json?: JSONContent; collection_ids?: string[] },
  ): Promise<Template> {
    let out: Template | undefined;
    await this.db.transaction('rw', [this.db.templates, this.db.outbox], async () => {
      const t = await this.db.templates.get(id);
      if (!t) throw new Error('Template not found');
      out = { ...t, ...patch, updated_at: nowIso() };
      await this.db.templates.put(out);
      await this.queue('templates', id);
    });
    return out!;
  }

  async deleteTemplate(id: string): Promise<void> {
    await this.db.transaction('rw', [this.db.templates, this.db.outbox], async () => {
      const t = await this.db.templates.get(id);
      if (!t) return;
      await this.db.templates.put({ ...t, deleted: true, updated_at: nowIso() });
      await this.queue('templates', id);
    });
  }

  // ───────────────────────────── Attachments ─────────────────────────────

  async addAttachment(noteId: string, file: Blob, name: string, kind?: AttachmentKind): Promise<Attachment> {
    const ts = nowIso();
    const mime = file.type || guessMime(name);
    const kindOf = kind ?? kindFromMime(mime);
    const a: Attachment = {
      id: uuid(),
      note_id: noteId,
      owner_id: this.owner,
      kind: kindOf,
      name,
      storage_path: null,
      mime,
      bytes: file.size,
      // Images and PDFs get read by the AI in the background (phase 2).
      status: kindOf === 'image' || kindOf === 'pdf' ? 'processing' : 'external',
      page_count: null,
      extracted_text: null,
      error: null,
      created_at: ts,
      updated_at: ts,
      uploaded: false,
    };
    await this.db.transaction('rw', [this.db.attachments, this.db.blobs, this.db.outbox], async () => {
      await this.db.blobs.put({ id: a.id, blob: file });
      await this.db.attachments.add(a);
      await this.queue('attachments', a.id);
    });
    return a;
  }

  async getAttachment(id: string): Promise<Attachment | undefined> {
    return this.db.attachments.get(id);
  }

  async getAttachmentBlob(id: string): Promise<Blob | undefined> {
    return (await this.db.blobs.get(id))?.blob;
  }

  async listAttachments(noteId: string): Promise<Attachment[]> {
    return this.db.attachments.where('note_id').equals(noteId).toArray();
  }

  // ───────────────────────────── Search ─────────────────────────────

  async searchTitles(query: string, limit = 8): Promise<Note[]> {
    const q = query.trim().toLowerCase();
    const notes = await this.listNotes({ sort: 'updated' });
    if (!q) return notes.slice(0, limit);
    const scored = notes
      .map((n) => {
        const t = (n.title || 'Untitled').toLowerCase();
        const idx = t.indexOf(q);
        const wordStart = idx === 0 || (idx > 0 && /\W/.test(t[idx - 1]));
        return { n, score: idx < 0 ? -1 : idx === 0 ? 3 : wordStart ? 2 : 1 };
      })
      .filter((s) => s.score > 0)
      .sort((a, b) => b.score - a.score || b.n.updated_at.localeCompare(a.n.updated_at));
    return scored.slice(0, limit).map((s) => s.n);
  }

  async search(query: string, filters: SearchFilters = {}): Promise<SearchHit[]> {
    const terms = query.toLowerCase().split(/\s+/).filter(Boolean);
    let notes = await this.listNotes({ sort: 'updated', collectionId: filters.collectionId ?? undefined });
    if (filters.source) notes = notes.filter((n) => n.source === filters.source);
    if (filters.from) notes = notes.filter((n) => n.updated_at.slice(0, 10) >= filters.from!);
    if (filters.to) notes = notes.filter((n) => n.updated_at.slice(0, 10) <= filters.to!);
    if (filters.hasAttachment) {
      const withAtt = new Set<string>();
      await this.db.attachments.each((a) => withAtt.add(a.note_id));
      notes = notes.filter((n) => withAtt.has(n.id) || attachmentIds(n.content_json).length > 0);
    }
    const hits: SearchHit[] = [];
    for (const note of notes) {
      const title = (note.title || '').toLowerCase();
      const body = docText(note.content_json);
      const lower = body.toLowerCase();
      if (terms.length && !terms.every((t) => title.includes(t) || lower.includes(t))) continue;
      const titleMatch = terms.length > 0 && terms.every((t) => title.includes(t));
      let ex: SearchHit['excerpt'] = null;
      const first = terms.map((t) => ({ t, i: lower.indexOf(t) })).filter((x) => x.i >= 0).sort((a, b) => a.i - b.i)[0];
      if (first) {
        const start = Math.max(0, first.i - 60);
        ex = {
          before: (start > 0 ? '…' : '') + body.slice(start, first.i).replace(/\s+/g, ' '),
          match: body.slice(first.i, first.i + first.t.length),
          after: body.slice(first.i + first.t.length, first.i + first.t.length + 100).replace(/\s+/g, ' '),
        };
      }
      hits.push({ note, excerpt: ex, titleMatch });
    }
    hits.sort((a, b) => Number(b.titleMatch) - Number(a.titleMatch) || b.note.updated_at.localeCompare(a.note.updated_at));
    return hits;
  }

  async addVoiceRecording(
    noteId: string,
    input: { transcript: VoiceSegment[]; storage_path?: string | null; duration_s?: number | null },
  ): Promise<VoiceRecording> {
    const ts = nowIso();
    const rec: VoiceRecording = {
      id: uuid(),
      note_id: noteId,
      owner_id: this.owner,
      storage_path: input.storage_path ?? null,
      duration_s: input.duration_s ?? null,
      transcript_json: { segments: input.transcript },
      status: 'ready',
      created_at: ts,
      updated_at: ts,
    };
    await this.db.transaction('rw', [this.db.voice_recordings, this.db.outbox], async () => {
      await this.db.voice_recordings.add(rec);
      await this.queue('voice_recordings', rec.id);
    });
    return rec;
  }

  async listVoiceRecordings(noteId: string): Promise<VoiceRecording[]> {
    return this.db.voice_recordings.where('note_id').equals(noteId).toArray();
  }

  // ───────────────────────────── Attachments (phase 2) ─────────────────────────────

  async updateAttachment(id: string, patch: Partial<Pick<Attachment, 'status' | 'extracted_text' | 'page_count' | 'error'>>): Promise<void> {
    await this.db.transaction('rw', [this.db.attachments, this.db.outbox], async () => {
      const a = await this.db.attachments.get(id);
      if (!a) return;
      await this.db.attachments.put({ ...a, ...patch, updated_at: nowIso() });
      await this.queue('attachments', id);
    });
  }

  // ───────────────────────────── Chunks (embeddings) ─────────────────────────────

  /**
   * Replace the chunks for one note (attachmentId null) or one of its files.
   * Ids are deterministic per slot, so re-embedding updates rows in place and
   * surplus old slots are soft-deleted (so the deletion syncs too).
   */
  async replaceChunks(
    noteId: string,
    attachmentId: string | null,
    chunks: { id: string; ordinal: number; text: string; page: number | null; content_hash: string; embedding: number[] }[],
  ): Promise<void> {
    const ts = nowIso();
    await this.db.transaction('rw', [this.db.chunks, this.db.outbox], async () => {
      const existing = (await this.db.chunks.where('note_id').equals(noteId).toArray()).filter((c) => (c.attachment_id ?? null) === attachmentId);
      const keep = new Set(chunks.map((c) => c.id));
      for (const c of chunks) {
        const prev = existing.find((e) => e.id === c.id);
        const row: Chunk = {
          ...c,
          note_id: noteId,
          attachment_id: attachmentId,
          owner_id: this.owner,
          created_at: prev?.created_at ?? ts,
          updated_at: ts,
          deleted: false,
        };
        await this.db.chunks.put(row);
        await this.queue('chunks', c.id);
      }
      for (const old of existing) {
        if (keep.has(old.id) || old.deleted) continue;
        await this.db.chunks.put({ ...old, deleted: true, text: '', embedding: [], updated_at: ts });
        await this.queue('chunks', old.id);
      }
    });
  }

  async liveChunks(): Promise<Chunk[]> {
    return this.db.chunks.filter((c) => !c.deleted && c.embedding.length > 0).toArray();
  }

  async chunksForNote(noteId: string): Promise<Chunk[]> {
    return (await this.db.chunks.where('note_id').equals(noteId).toArray()).filter((c) => !c.deleted);
  }

  // ───────────────────────────── Chats ─────────────────────────────

  async createChat(model: string, title = ''): Promise<Chat> {
    const ts = nowIso();
    const chat: Chat = { id: uuid(), owner_id: this.owner, title, model, created_at: ts, updated_at: ts, deleted: false };
    await this.db.transaction('rw', [this.db.chats, this.db.outbox], async () => {
      await this.db.chats.add(chat);
      await this.queue('chats', chat.id);
    });
    return chat;
  }

  async getChat(id: string): Promise<Chat | undefined> {
    const c = await this.db.chats.get(id);
    return c && !c.deleted ? c : undefined;
  }

  async listChats(): Promise<Chat[]> {
    const rows = await this.db.chats.filter((c) => !c.deleted).toArray();
    return rows.sort((a, b) => b.updated_at.localeCompare(a.updated_at));
  }

  async updateChat(id: string, patch: Partial<Pick<Chat, 'title' | 'model'>>): Promise<void> {
    await this.db.transaction('rw', [this.db.chats, this.db.outbox], async () => {
      const c = await this.db.chats.get(id);
      if (!c) return;
      await this.db.chats.put({ ...c, ...patch, updated_at: nowIso() });
      await this.queue('chats', id);
    });
  }

  async deleteChat(id: string): Promise<void> {
    await this.db.transaction('rw', [this.db.chats, this.db.chat_messages, this.db.tombstones, this.db.outbox], async () => {
      await this.db.chat_messages.where('chat_id').equals(id).delete();
      await this.db.chats.delete(id);
      await this.tombstone('chats', id);
    });
  }

  async listChatMessages(chatId: string): Promise<ChatMessage[]> {
    const rows = await this.db.chat_messages.where('chat_id').equals(chatId).toArray();
    return rows.sort((a, b) => a.created_at.localeCompare(b.created_at));
  }

  async putChatMessage(msg: Omit<ChatMessage, 'owner_id' | 'created_at' | 'updated_at'> & { created_at?: string }): Promise<ChatMessage> {
    const ts = nowIso();
    let out: ChatMessage | undefined;
    await this.db.transaction('rw', [this.db.chat_messages, this.db.chats, this.db.outbox], async () => {
      const prev = await this.db.chat_messages.get(msg.id);
      out = { ...msg, owner_id: this.owner, created_at: prev?.created_at ?? msg.created_at ?? ts, updated_at: ts };
      await this.db.chat_messages.put(out);
      await this.queue('chat_messages', msg.id);
      const chat = await this.db.chats.get(msg.chat_id);
      if (chat) {
        await this.db.chats.put({ ...chat, updated_at: ts });
        await this.queue('chats', chat.id);
      }
    });
    return out!;
  }

  // ───────────────────────────── "About me" context note ─────────────────────────────

  async getAboutMe(): Promise<Note | undefined> {
    return this.db.notes.filter((n) => !n.trashed_at && (n.source_meta as { aboutMe?: boolean })?.aboutMe === true).first();
  }

  async setAboutMe(markdown: string): Promise<Note> {
    const existing = await this.getAboutMe();
    const content = fromMarkdown(markdown);
    if (existing) return this.updateNote(existing.id, { content_json: content });
    return this.createNote({ title: 'About me', content_json: content, source: 'chat', source_meta: { aboutMe: true }, versionReason: 'edit' });
  }

  async pendingChangeCount(): Promise<number> {
    const rows = await this.db.outbox.toArray();
    return new Set(rows.map((r) => `${r.table}|${r.key}`)).size;
  }

  // ───────────────────────────── internals ─────────────────────────────

  private async tombstone(table: SyncTable, rowId: string): Promise<void> {
    const ts = nowIso();
    const t = { id: `${table}:${rowId}`, table_name: table, row_id: rowId, owner_id: this.owner, deleted_at: ts, updated_at: ts };
    await this.db.tombstones.put(t);
    await this.queue('tombstones', t.id);
  }
}

export function keyOf(table: SyncTable, row: Record<string, unknown>): string {
  if (table === 'note_collections') return membershipKey(String(row.note_id), String(row.collection_id));
  if (table === 'note_links') return linkKey(String(row.from_note), String(row.to_note));
  return String(row.id);
}

export function kindFromMime(mime: string): AttachmentKind {
  if (mime.startsWith('image/')) return 'image';
  if (mime === 'application/pdf') return 'pdf';
  if (mime.startsWith('audio/')) return 'audio';
  if (mime === 'message/rfc822') return 'email';
  return 'file';
}

export function guessMime(name: string): string {
  const ext = name.toLowerCase().split('.').pop() ?? '';
  const map: Record<string, string> = {
    png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml',
    pdf: 'application/pdf', md: 'text/markdown', txt: 'text/plain', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav',
    webm: 'audio/webm', eml: 'message/rfc822', json: 'application/json', csv: 'text/csv',
  };
  return map[ext] ?? 'application/octet-stream';
}
