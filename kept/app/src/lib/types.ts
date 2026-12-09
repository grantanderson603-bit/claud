/**
 * Kept data model. Field names match the Supabase columns (snake_case) so rows
 * move between IndexedDB and Postgres without mapping.
 */
import type { JSONContent } from '@tiptap/core';

export type ISODate = string;

export type NoteSource = 'typed' | 'voice' | 'clip' | 'email' | 'api' | 'import' | 'share' | 'chat';
export type VersionReason = 'edit' | 'restore' | 'cleanup' | 'voice' | 'chat' | 'import';

export interface Note {
  id: string;
  owner_id: string | null;
  title: string;
  content_json: JSONContent;
  content_md: string;
  created_at: ISODate;
  updated_at: ISODate;
  trashed_at: ISODate | null;
  pinned_at: ISODate | null;
  pin_order: number | null;
  source: NoteSource;
  source_meta: Record<string, unknown>;
}

export interface NoteVersion {
  id: string;
  note_id: string;
  owner_id: string | null;
  content_json: JSONContent;
  content_md: string;
  title: string;
  author_id: string | null;
  author_label: string | null;
  created_at: ISODate;
  updated_at: ISODate;
  reason: VersionReason;
}

export interface Collection {
  id: string;
  owner_id: string | null;
  name: string;
  description: string;
  created_at: ISODate;
  updated_at: ISODate;
  pinned_at: ISODate | null;
  pin_order: number | null;
  trashed_at: ISODate | null;
}

/** Membership row. Removal is a soft delete so it can sync to other devices. */
export interface NoteCollection {
  note_id: string;
  collection_id: string;
  owner_id: string | null;
  created_at: ISODate;
  updated_at: ISODate;
  deleted: boolean;
}

/** Link created by an `@` mention. Soft-deleted when the mention is removed. */
export interface NoteLink {
  from_note: string;
  to_note: string;
  owner_id: string | null;
  updated_at: ISODate;
  deleted: boolean;
}

export type AttachmentKind = 'image' | 'pdf' | 'file' | 'audio' | 'email';
export type AttachmentStatus = 'processing' | 'understood' | 'error' | 'external';

export interface Attachment {
  id: string;
  note_id: string;
  owner_id: string | null;
  kind: AttachmentKind;
  name: string;
  storage_path: string | null;
  mime: string;
  bytes: number;
  status: AttachmentStatus;
  page_count: number | null;
  extracted_text: string | null;
  error: string | null;
  created_at: ISODate;
  updated_at: ISODate;
  /** Local only: true once the file has been uploaded to Storage. */
  uploaded?: boolean;
}

export interface AttachmentBlob {
  id: string;
  blob: Blob;
}

export interface Template {
  id: string;
  owner_id: string | null;
  name: string;
  content_json: JSONContent;
  collection_ids: string[];
  shared_with: string[];
  created_at: ISODate;
  updated_at: ISODate;
  deleted: boolean;
}

export interface VoiceRecording {
  id: string;
  note_id: string;
  owner_id: string | null;
  storage_path: string | null;
  duration_s: number | null;
  transcript_json: { segments: { speaker: string; start: number; end: number; text: string }[] };
  status: 'processing' | 'ready' | 'error';
  created_at: ISODate;
  updated_at: ISODate;
}

/** Permanent deletions, so they reach other devices. */
export interface Tombstone {
  id: string;
  table_name: SyncTable;
  row_id: string;
  owner_id: string | null;
  deleted_at: ISODate;
  updated_at: ISODate;
}

export type SyncTable =
  | 'chunks'
  | 'chats'
  | 'chat_messages'
  | 'notes'
  | 'note_versions'
  | 'collections'
  | 'note_collections'
  | 'note_links'
  | 'attachments'
  | 'templates'
  | 'voice_recordings'
  | 'tombstones';

export interface OutboxEntry {
  seq?: number;
  table: SyncTable;
  key: string;
  at: ISODate;
}

export type SortKey = 'updated' | 'created' | 'title';

export interface SearchFilters {
  collectionId?: string | null;
  from?: string | null; // yyyy-mm-dd
  to?: string | null;
  source?: NoteSource | null;
  hasAttachment?: boolean;
  /** Deep Search (semantic matches) switched on. */
  deep?: boolean;
}

export interface SearchHit {
  note: Note;
  /** Short excerpt around the first body match, with the match bounds. */
  excerpt: { before: string; match: string; after: string } | null;
  titleMatch: boolean;
}

/** An embedded piece of a note or of a file's extracted text (Deep Search, Heads Up, Chat). */
export interface Chunk {
  id: string;
  note_id: string;
  attachment_id: string | null;
  owner_id: string | null;
  ordinal: number;
  text: string;
  embedding: number[];
  page: number | null;
  content_hash: string;
  created_at: ISODate;
  updated_at: ISODate;
  deleted: boolean;
}

export interface Chat {
  id: string;
  owner_id: string | null;
  title: string;
  model: string;
  created_at: ISODate;
  updated_at: ISODate;
  deleted: boolean;
}

/** UI parts of a chat message (also hold the model-format messages for replay). */
export type ChatPart =
  | { type: 'text'; text: string }
  | { type: 'context'; notes: { id: string; title: string }[]; collections: { id: string; name: string }[] }
  | { type: 'tool'; toolCallId: string; toolName: string; input: unknown; output: unknown; label: string }
  | { type: 'model-messages'; messages: unknown[] }
  | { type: 'error'; code: string; message: string }
  | { type: 'notice'; text: string };

export interface ChatMessage {
  id: string;
  chat_id: string;
  owner_id: string | null;
  role: 'user' | 'assistant';
  parts: ChatPart[];
  feedback: 'up' | 'down' | null;
  feedback_text: string | null;
  model: string | null;
  created_at: ISODate;
  updated_at: ISODate;
}
