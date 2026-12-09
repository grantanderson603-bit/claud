/**
 * The remote side of sync. Production uses Supabase (supabaseAdapter.ts);
 * tests use an in-memory adapter.
 */
import type { SyncTable, Tombstone } from '../types';

export type Row = Record<string, unknown>;

export interface PullResult {
  rows: Row[];
  /** Opaque cursor to pass as `since` next time (server write time of the last row). */
  cursor: string | null;
}

export interface PushResult {
  /** Keys (see keyOf) of rows the server accepted. */
  accepted: string[];
  /** Keys of rows the server rejected permanently (e.g. parent deleted); they are dropped from the outbox. */
  rejected: string[];
}

export interface SyncAdapter {
  /** Upsert rows into `table`. */
  push(table: SyncTable, rows: Row[]): Promise<PushResult>;
  /** Rows of `table` written on the server since `since` (null = everything), oldest first. */
  pull(table: SyncTable, since: string | null): Promise<PullResult>;
  /** Delete the rows named by the tombstones, then store the tombstones. */
  applyTombstones(tombstones: Tombstone[]): Promise<PushResult>;
  uploadBlob(path: string, blob: Blob): Promise<void>;
  downloadBlob(path: string): Promise<Blob>;
}

/** Push/pull order: parents before children so foreign keys are satisfied. */
export const SYNC_TABLES: SyncTable[] = [
  'notes',
  'collections',
  'templates',
  'note_versions',
  'note_collections',
  'note_links',
  'attachments',
  'voice_recordings',
  'chunks',
  'chats',
  'chat_messages',
  'tombstones',
];

/** Primary-key columns per table (used for upsert conflict targets and deletes). */
export const PRIMARY_KEYS: Record<SyncTable, string[]> = {
  notes: ['id'],
  note_versions: ['id'],
  collections: ['id'],
  note_collections: ['note_id', 'collection_id'],
  note_links: ['from_note', 'to_note'],
  attachments: ['id'],
  templates: ['id'],
  voice_recordings: ['id'],
  tombstones: ['id'],
  chunks: ['id'],
  chats: ['id'],
  chat_messages: ['id'],
};

/** Columns that exist only on the device and are never sent to the server. */
export const LOCAL_ONLY_COLUMNS: Partial<Record<SyncTable, string[]>> = {
  attachments: ['uploaded'],
};

/** Columns that exist only on the server and are never stored locally. */
export const SERVER_ONLY_COLUMNS = ['synced_at'];
