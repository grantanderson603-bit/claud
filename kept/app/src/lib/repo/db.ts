import Dexie, { type Table } from 'dexie';
import type {
  Chat,
  ChatMessage,
  Chunk,
  Attachment,
  AttachmentBlob,
  Collection,
  Note,
  NoteCollection,
  NoteLink,
  NoteVersion,
  OutboxEntry,
  Template,
  Tombstone,
  VoiceRecording,
} from '../types';

export interface MetaRow {
  key: string;
  value: unknown;
}

/** Offline-first store. Every table mirrors a Supabase table except blobs/outbox/meta. */
export class KeptDB extends Dexie {
  notes!: Table<Note, string>;
  note_versions!: Table<NoteVersion, string>;
  collections!: Table<Collection, string>;
  note_collections!: Table<NoteCollection, [string, string]>;
  note_links!: Table<NoteLink, [string, string]>;
  attachments!: Table<Attachment, string>;
  blobs!: Table<AttachmentBlob, string>;
  templates!: Table<Template, string>;
  voice_recordings!: Table<VoiceRecording, string>;
  tombstones!: Table<Tombstone, string>;
  outbox!: Table<OutboxEntry, number>;
  meta!: Table<MetaRow, string>;
  chunks!: Table<Chunk, string>;
  chats!: Table<Chat, string>;
  chat_messages!: Table<ChatMessage, string>;

  constructor(name = 'kept') {
    super(name);
    this.version(1).stores({
      notes: 'id, updated_at, created_at, trashed_at, pinned_at',
      note_versions: 'id, note_id, created_at',
      collections: 'id, name, updated_at, trashed_at, pinned_at',
      note_collections: '[note_id+collection_id], note_id, collection_id',
      note_links: '[from_note+to_note], from_note, to_note',
      attachments: 'id, note_id',
      blobs: 'id',
      templates: 'id, name',
      voice_recordings: 'id, note_id',
      tombstones: 'id, table_name',
      outbox: '++seq, [table+key]',
      meta: 'key',
    });
    // Phase 2: embeddings and chat history.
    this.version(2).stores({
      chunks: 'id, note_id, attachment_id',
      chats: 'id, updated_at',
      chat_messages: 'id, chat_id, created_at',
    });
  }
}

export function uuid(): string {
  const c = globalThis.crypto as Crypto | undefined;
  if (c && typeof c.randomUUID === 'function') return c.randomUUID();
  const b = new Uint8Array(16);
  if (c) c.getRandomValues(b);
  else for (let i = 0; i < 16; i++) b[i] = Math.floor(Math.random() * 256);
  b[6] = (b[6] & 0x0f) | 0x40;
  b[8] = (b[8] & 0x3f) | 0x80;
  const h = [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}
