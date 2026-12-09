/**
 * Offline-first sync: local writes land in IndexedDB and the outbox; this
 * engine pushes them when online and pulls other devices' changes.
 * Conflicts: last writer (by updated_at) wins per row; when a pulled note
 * replaces unpushed local edits, the local content is saved as a version first,
 * so nothing is ever lost.
 */
import type { Table } from 'dexie';
import { DexieNotesRepository, keyOf, nowIso } from '../repo/dexieRepository';
import { uuid } from '../repo/db';
import type { Attachment, Note, NoteVersion, OutboxEntry, SyncTable, Tombstone } from '../types';
import { SYNC_TABLES, type Row, type SyncAdapter } from './SyncAdapter';
import { parseEmbedding } from '../ai/vector';

export type SyncState = 'local-only' | 'offline' | 'syncing' | 'up-to-date' | 'waiting' | 'error';

export interface SyncStatus {
  state: SyncState;
  pending: number;
  lastSyncedAt: string | null;
  error: string | null;
}

type AnyTable = Table<Row, unknown>;

function tableOf(repo: DexieNotesRepository, t: SyncTable): AnyTable {
  return repo.db.table(t) as unknown as AnyTable;
}

function dexieKey(t: SyncTable, key: string): unknown {
  if (t === 'note_collections' || t === 'note_links') return key.split(':');
  return key;
}

export class SyncEngine {
  status: SyncStatus;
  private listeners = new Set<(s: SyncStatus) => void>();
  private running: Promise<void> | null = null;
  private timers: ReturnType<typeof setInterval>[] = [];
  private cleanup: (() => void)[] = [];

  constructor(
    readonly repo: DexieNotesRepository,
    readonly adapter: SyncAdapter | null,
  ) {
    this.status = { state: adapter ? 'waiting' : 'local-only', pending: 0, lastSyncedAt: null, error: null };
  }

  subscribe(fn: (s: SyncStatus) => void): () => void {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  private setStatus(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch };
    this.listeners.forEach((l) => l(this.status));
  }

  private online(): boolean {
    return typeof navigator === 'undefined' || navigator.onLine !== false;
  }

  start(): void {
    if (typeof window === 'undefined') return;
    const kick = () => void this.syncNow();
    const offline = () => void this.refreshPending('offline');
    window.addEventListener('online', kick);
    window.addEventListener('offline', offline);
    window.addEventListener('focus', kick);
    this.cleanup.push(() => {
      window.removeEventListener('online', kick);
      window.removeEventListener('offline', offline);
      window.removeEventListener('focus', kick);
    });
    // Push soon after local edits; pull other devices' changes every 30 s.
    this.timers.push(
      setInterval(async () => {
        const pending = await this.repo.pendingChangeCount();
        if (pending > 0) void this.syncNow({ pullToo: false });
        else if (this.status.pending !== 0) this.setStatus({ pending });
      }, 4000),
    );
    this.timers.push(setInterval(kick, 30000));
    kick();
  }

  stop(): void {
    this.timers.forEach(clearInterval);
    this.timers = [];
    this.cleanup.forEach((c) => c());
    this.cleanup = [];
  }

  private async refreshPending(state?: SyncState): Promise<void> {
    const pending = await this.repo.pendingChangeCount();
    this.setStatus({ pending, ...(state ? { state } : {}) });
  }

  async syncNow(opts: { pullToo?: boolean } = {}): Promise<void> {
    if (this.running) return this.running;
    this.running = this.run(opts.pullToo !== false).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(pullToo: boolean): Promise<void> {
    if (!this.adapter) return this.refreshPending('local-only');
    if (!this.online()) return this.refreshPending('offline');
    this.setStatus({ state: 'syncing', error: null });
    try {
      await this.push(this.adapter);
      if (pullToo) await this.pull(this.adapter);
      const pending = await this.repo.pendingChangeCount();
      this.setStatus({ state: pending ? 'waiting' : 'up-to-date', pending, lastSyncedAt: nowIso() });
    } catch (e) {
      const pending = await this.repo.pendingChangeCount();
      this.setStatus({
        state: this.online() ? 'error' : 'offline',
        pending,
        error: e instanceof Error ? e.message : String(e),
      });
    }
  }

  // ───────────────────────────── push ─────────────────────────────

  private async push(adapter: SyncAdapter): Promise<void> {
    const db = this.repo.db;
    const entries = await db.outbox.toArray();
    if (!entries.length) return;
    const byKey = new Map<string, OutboxEntry>();
    for (const e of entries) {
      const k = `${e.table}|${e.key}`;
      const prev = byKey.get(k);
      if (!prev || (e.seq ?? 0) > (prev.seq ?? 0)) byKey.set(k, e);
    }
    for (const table of SYNC_TABLES) {
      const mine = [...byKey.values()].filter((e) => e.table === table);
      if (!mine.length) continue;
      const rows: Row[] = [];
      const gone: OutboxEntry[] = [];
      for (const e of mine) {
        const row = (await tableOf(this.repo, table).get(dexieKey(table, e.key) as never)) as Row | undefined;
        if (!row) gone.push(e);
        else if (row.owner_id) rows.push(row);
      }
      if (table === 'attachments') {
        for (const row of rows) await this.uploadIfNeeded(adapter, row as unknown as Attachment);
      }
      let accepted: string[] = [];
      let rejected: string[] = [];
      if (rows.length) {
        const res =
          table === 'tombstones'
            ? await adapter.applyTombstones(rows as unknown as Tombstone[])
            : await adapter.push(
                table,
                // re-read attachments, which may have gained a storage_path
                table === 'attachments'
                  ? ((await Promise.all(rows.map((r) => tableOf(this.repo, table).get(r.id as never)))) as Row[])
                  : rows,
              );
        accepted = res.accepted;
        rejected = res.rejected;
      }
      const done = new Set([...accepted, ...rejected, ...gone.map((g) => g.key)]);
      await db.transaction('rw', db.outbox, async () => {
        for (const e of mine) {
          if (!done.has(e.key)) continue;
          await db.outbox
            .where('[table+key]')
            .equals([table, e.key])
            .filter((x) => (x.seq ?? 0) <= (e.seq ?? 0))
            .delete();
        }
      });
    }
  }

  private async uploadIfNeeded(adapter: SyncAdapter, a: Attachment): Promise<void> {
    if (a.uploaded || !a.owner_id) return;
    const blob = await this.repo.getAttachmentBlob(a.id);
    if (!blob) return;
    const path = `${a.owner_id}/${a.id}/${a.name.replace(/[^\w.\- ]+/g, '_')}`;
    await adapter.uploadBlob(path, blob);
    await this.repo.db.attachments.update(a.id, { storage_path: path, uploaded: true });
  }

  /** Fetch an attachment's file from Storage when this device doesn't have it yet. */
  async ensureBlob(attachmentId: string): Promise<Blob | undefined> {
    const local = await this.repo.getAttachmentBlob(attachmentId);
    if (local || !this.adapter) return local;
    const a = await this.repo.getAttachment(attachmentId);
    if (!a?.storage_path) return undefined;
    const blob = await this.adapter.downloadBlob(a.storage_path);
    await this.repo.db.blobs.put({ id: attachmentId, blob });
    return blob;
  }

  // ───────────────────────────── pull ─────────────────────────────

  private async pull(adapter: SyncAdapter): Promise<void> {
    const db = this.repo.db;
    for (const table of SYNC_TABLES) {
      for (let page = 0; page < 100; page++) {
        const metaKey = `pull:${table}`;
        const since = ((await db.meta.get(metaKey))?.value as string | undefined) ?? null;
        const { rows, cursor } = await adapter.pull(table, since);
        if (!rows.length) break;
        for (const row of rows) await this.applyRemote(table, row);
        await db.meta.put({ key: metaKey, value: cursor });
        if (cursor === since) break;
      }
    }
  }

  private async applyRemote(table: SyncTable, remote: Row): Promise<void> {
    const db = this.repo.db;
    if (table === 'tombstones') {
      const t = remote as unknown as Tombstone;
      await this.applyTombstoneLocally(t);
      await db.tombstones.put(t);
      return;
    }
    const key = keyOf(table, remote);
    const t = tableOf(this.repo, table);
    const tombstoned = table === 'notes' || table === 'collections' ? await db.tombstones.get(`${table}:${key}`) : undefined;
    if (tombstoned) return;
    await db.transaction('rw', [t, db.outbox, db.note_versions], async () => {
      const local = (await t.get(dexieKey(table, key) as never)) as Row | undefined;
      if (local && String(local.updated_at) >= String(remote.updated_at)) return; // ours is newer: it will push
      const pending = await db.outbox.where('[table+key]').equals([table, key]).count();
      if (table === 'notes' && local && pending) {
        const l = local as unknown as Note;
        const r = remote as unknown as Note;
        if (l.content_md !== r.content_md || l.title !== r.title) {
          const ts = nowIso();
          const v: NoteVersion = {
            id: uuid(),
            note_id: l.id,
            owner_id: l.owner_id,
            content_json: l.content_json,
            content_md: l.content_md,
            title: l.title,
            author_id: l.owner_id,
            author_label: 'This device (replaced by a newer edit)',
            created_at: ts,
            updated_at: ts,
            reason: 'edit',
          };
          await db.note_versions.add(v);
          await db.outbox.add({ table: 'note_versions', key: v.id, at: ts });
        }
      }
      if (pending) await db.outbox.where('[table+key]').equals([table, key]).delete();
      const next: Row =
        table === 'attachments'
          ? { ...remote, uploaded: true }
          : table === 'chunks'
            ? { ...remote, embedding: parseEmbedding(remote.embedding) }
            : remote;
      await t.put(next);
    });
  }

  private async applyTombstoneLocally(t: Tombstone): Promise<void> {
    const d = this.repo.db;
    const id = t.row_id;
    await d.transaction('rw', [d.notes, d.note_versions, d.note_collections, d.note_links, d.attachments, d.blobs, d.voice_recordings, d.collections, d.templates, d.chats, d.chat_messages, d.chunks, d.outbox], async () => {
      if (t.table_name === 'notes') {
        await d.chunks.where('note_id').equals(id).delete();
        await d.note_versions.where('note_id').equals(id).delete();
        await d.note_collections.where('note_id').equals(id).delete();
        await d.note_links.where('from_note').equals(id).delete();
        await d.note_links.where('to_note').equals(id).delete();
        const atts = await d.attachments.where('note_id').equals(id).toArray();
        await d.blobs.bulkDelete(atts.map((a) => a.id));
        await d.attachments.bulkDelete(atts.map((a) => a.id));
        await d.voice_recordings.where('note_id').equals(id).delete();
        await d.notes.delete(id);
      } else if (t.table_name === 'collections') {
        await d.note_collections.where('collection_id').equals(id).delete();
        await d.collections.delete(id);
      } else if (t.table_name === 'templates') {
        await d.templates.delete(id);
      } else if (t.table_name === 'chats') {
        await d.chat_messages.where('chat_id').equals(id).delete();
        await d.chats.delete(id);
      }
      await d.outbox.where('[table+key]').equals([t.table_name, id]).delete();
    });
  }
}
