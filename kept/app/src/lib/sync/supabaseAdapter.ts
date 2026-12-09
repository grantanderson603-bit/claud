import type { SupabaseClient } from '@supabase/supabase-js';
import type { SyncTable, Tombstone } from '../types';
import { keyOf } from '../repo/dexieRepository';
import { LOCAL_ONLY_COLUMNS, PRIMARY_KEYS, SERVER_ONLY_COLUMNS, type PullResult, type PushResult, type Row, type SyncAdapter } from './SyncAdapter';

const BUCKET = 'attachments';
const PAGE = 500;

function clean(table: SyncTable, row: Row): Row {
  const out: Row = { ...row };
  for (const c of LOCAL_ONLY_COLUMNS[table] ?? []) delete out[c];
  for (const c of SERVER_ONLY_COLUMNS) delete out[c];
  // pgvector can't store an empty vector: soft-deleted chunks carry null.
  if (table === 'chunks' && Array.isArray(out.embedding) && out.embedding.length === 0) out.embedding = null;
  return out;
}

/** Talks to the owner's Supabase project. Row Level Security scopes every query to the signed-in user. */
export class SupabaseSyncAdapter implements SyncAdapter {
  constructor(private readonly sb: SupabaseClient) {}

  async push(table: SyncTable, rows: Row[]): Promise<PushResult> {
    if (!rows.length) return { accepted: [], rejected: [] };
    const payload = rows.map((r) => clean(table, r));
    const onConflict = PRIMARY_KEYS[table].join(',');
    const { error } = await this.sb.from(table).upsert(payload, { onConflict });
    if (!error) return { accepted: rows.map((r) => keyOf(table, r)), rejected: [] };
    // Foreign-key / check violations: retry one by one so one bad row can't block the rest.
    if (error.code === '23503' || error.code === '23514' || error.code === '22P02') {
      const accepted: string[] = [];
      const rejected: string[] = [];
      for (let i = 0; i < rows.length; i++) {
        const res = await this.sb.from(table).upsert([payload[i]], { onConflict });
        (res.error ? rejected : accepted).push(keyOf(table, rows[i]));
      }
      return { accepted, rejected };
    }
    throw new Error(`Sync push to ${table} failed: ${error.message}`);
  }

  async pull(table: SyncTable, since: string | null): Promise<PullResult> {
    let q = this.sb.from(table).select('*').order('synced_at', { ascending: true }).limit(PAGE);
    if (since) q = q.gt('synced_at', since);
    const { data, error } = await q;
    if (error) throw new Error(`Sync pull from ${table} failed: ${error.message}`);
    const rows = (data ?? []) as Row[];
    const cursor = rows.length ? String(rows[rows.length - 1].synced_at) : since;
    return { rows: rows.map((r) => clean(table, r)), cursor };
  }

  async applyTombstones(tombstones: Tombstone[]): Promise<PushResult> {
    const accepted: string[] = [];
    for (const t of tombstones) {
      if (t.table_name === 'notes' || t.table_name === 'collections' || t.table_name === 'templates' || t.table_name === 'chats') {
        const { error } = await this.sb.from(t.table_name).delete().eq('id', t.row_id);
        if (error) throw new Error(`Sync delete failed: ${error.message}`);
      }
      const { error } = await this.sb.from('tombstones').upsert([clean('tombstones', t as unknown as Row)], { onConflict: 'id' });
      if (error) throw new Error(`Sync tombstone failed: ${error.message}`);
      accepted.push(t.id);
    }
    return { accepted, rejected: [] };
  }

  async uploadBlob(path: string, blob: Blob): Promise<void> {
    const { error } = await this.sb.storage.from(BUCKET).upload(path, blob, { upsert: true, contentType: blob.type || undefined });
    if (error) throw new Error(`Upload failed: ${error.message}`);
  }

  async downloadBlob(path: string): Promise<Blob> {
    const { data, error } = await this.sb.storage.from(BUCKET).download(path);
    if (error || !data) throw new Error(`Download failed: ${error?.message ?? 'no data'}`);
    return data;
  }
}
