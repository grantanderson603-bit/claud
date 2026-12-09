import { describe, expect, it } from 'vitest';
import { DexieNotesRepository, keyOf } from '@/lib/repo/dexieRepository';
import { SyncEngine } from '@/lib/sync/syncEngine';
import type { PullResult, PushResult, Row, SyncAdapter } from '@/lib/sync/SyncAdapter';
import type { SyncTable, Tombstone } from '@/lib/types';
import { fromMarkdown } from '@/lib/content';

/** An in-memory stand-in for the Supabase project, shared by "devices". */
class MemoryServer implements SyncAdapter {
  tables = new Map<SyncTable, Map<string, Row & { synced_at: string }>>();
  blobs = new Map<string, Blob>();
  private clock = 0;
  private t(table: SyncTable) {
    if (!this.tables.has(table)) this.tables.set(table, new Map());
    return this.tables.get(table)!;
  }
  private stamp() {
    return String(++this.clock).padStart(10, '0');
  }
  async push(table: SyncTable, rows: Row[]): Promise<PushResult> {
    for (const r of rows) {
      const clean = { ...r };
      delete clean.uploaded;
      this.t(table).set(keyOf(table, r), { ...clean, synced_at: this.stamp() });
    }
    return { accepted: rows.map((r) => keyOf(table, r)), rejected: [] };
  }
  async pull(table: SyncTable, since: string | null): Promise<PullResult> {
    const rows = [...this.t(table).values()]
      .filter((r) => !since || r.synced_at > since)
      .sort((a, b) => a.synced_at.localeCompare(b.synced_at));
    const cursor = rows.length ? rows[rows.length - 1].synced_at : since;
    return { rows: rows.map(({ synced_at: _s, ...rest }) => (void _s, rest)), cursor };
  }
  async applyTombstones(ts: Tombstone[]): Promise<PushResult> {
    for (const t of ts) {
      this.t(t.table_name).delete(t.row_id);
      if (t.table_name === 'notes') {
        for (const [k, v] of this.t('note_collections')) if (v.note_id === t.row_id) this.t('note_collections').delete(k);
      }
      this.t('tombstones').set(t.id, { ...(t as unknown as Row), synced_at: this.stamp() });
    }
    return { accepted: ts.map((t) => t.id), rejected: [] };
  }
  async uploadBlob(path: string, blob: Blob) {
    this.blobs.set(path, blob);
  }
  async downloadBlob(path: string) {
    const b = this.blobs.get(path);
    if (!b) throw new Error('missing');
    return b;
  }
}

const OWNER = '00000000-0000-4000-8000-000000000001';
const dbName = () => `sync-${Math.random().toString(36).slice(2)}`;

async function device(server: MemoryServer, name = dbName()) {
  const repo = new DexieNotesRepository(name);
  await repo.setOwner(OWNER);
  return { repo, engine: new SyncEngine(repo, server), name };
}

describe('sync', () => {
  it('Accept: pin order persists after reload and across devices', async () => {
    const server = new MemoryServer();
    const a = await device(server);
    const b = await device(server);
    const n1 = await a.repo.createNote({ title: 'One' });
    const n2 = await a.repo.createNote({ title: 'Two' });
    const c = await a.repo.createCollection('Projects');
    await a.repo.setPinned('note', n1.id, true);
    await a.repo.setPinned('note', n2.id, true);
    await a.repo.setPinned('collection', c.id, true);
    await a.repo.reorderPinned([
      { kind: 'collection', id: c.id },
      { kind: 'note', id: n2.id },
      { kind: 'note', id: n1.id },
    ]);
    await a.engine.syncNow();
    await b.engine.syncNow();
    const expected = ['Projects', 'Two', 'One'];
    expect((await b.repo.listPinned()).map((p) => p.title)).toEqual(expected);
    // Reload: a new repository instance on device A's database.
    const reloaded = new DexieNotesRepository(a.name);
    expect((await reloaded.listPinned()).map((p) => p.title)).toEqual(expected);
  });

  it('queues offline edits and clears the queue once synced', async () => {
    const server = new MemoryServer();
    const a = await device(server);
    const local = new SyncEngine(a.repo, null);
    await a.repo.createNote({ title: 'Offline thought' });
    await local.syncNow();
    expect(local.status.state).toBe('local-only');
    expect(await a.repo.pendingChangeCount()).toBeGreaterThan(0);
    await a.engine.syncNow();
    expect(await a.repo.pendingChangeCount()).toBe(0);
    expect(a.engine.status.state).toBe('up-to-date');
  });

  it('last writer wins and the losing local edit is kept as a version', async () => {
    const server = new MemoryServer();
    const a = await device(server);
    const b = await device(server);
    const note = await a.repo.createNote({ title: 'Shared', content_json: fromMarkdown('start') });
    await a.engine.syncNow();
    await b.engine.syncNow();
    await b.repo.updateNote(note.id, { content_json: fromMarkdown('edit from B (older)') });
    await new Promise((r) => setTimeout(r, 5));
    await a.repo.updateNote(note.id, { content_json: fromMarkdown('edit from A (newer)') });
    await a.engine.syncNow();
    // B pulls before pushing: A's newer edit wins, B's edit becomes a version.
    await (b.engine as unknown as { pull(x: SyncAdapter): Promise<void> }).pull(server);
    const got = await b.repo.getNote(note.id);
    expect(got?.content_md).toContain('edit from A');
    const versions = await b.repo.listVersions(note.id);
    expect(versions.some((v) => v.content_md.includes('edit from B'))).toBe(true);
  });

  it('propagates permanent deletes and collection removals', async () => {
    const server = new MemoryServer();
    const a = await device(server);
    const b = await device(server);
    const keep = await a.repo.createNote({ title: 'Keep' });
    const gone = await a.repo.createNote({ title: 'Gone' });
    const trips = await a.repo.createCollection('Trips');
    const work = await a.repo.createCollection('Work');
    await a.repo.addToCollection([keep.id], trips.id);
    await a.repo.addToCollection([keep.id], work.id);
    await a.engine.syncNow();
    await b.engine.syncNow();
    expect((await b.repo.collectionsForNote(keep.id)).map((c) => c.name)).toEqual(['Trips', 'Work']);

    await a.repo.removeFromCollection([keep.id], trips.id);
    await a.repo.deleteNotesForever([gone.id]);
    await a.engine.syncNow();
    await b.engine.syncNow();
    expect((await b.repo.collectionsForNote(keep.id)).map((c) => c.name)).toEqual(['Work']);
    expect(await b.repo.getNote(gone.id)).toBeUndefined();
  });

  it('uploads attachment files and fetches them on another device', async () => {
    const server = new MemoryServer();
    const a = await device(server);
    const b = await device(server);
    const note = await a.repo.createNote({ title: 'With file' });
    const att = await a.repo.addAttachment(note.id, new Blob(['hello'], { type: 'text/plain' }), 'hello.txt');
    await a.engine.syncNow();
    await b.engine.syncNow();
    const blob = await b.engine.ensureBlob(att.id);
    // (jsdom Blobs lose their methods inside fake-indexeddb, so check presence and the upload path)
    expect(blob).toBeTruthy();
    expect([...server.blobs.keys()][0]).toBe(`${OWNER}/${att.id}/hello.txt`);
  });
});
