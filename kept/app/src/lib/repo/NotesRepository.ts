/**
 * All data access goes through this interface. P1 ships the IndexedDB (Dexie)
 * implementation that syncs to Supabase through a SyncAdapter; P2+ (chat tools,
 * embeddings, capture APIs) call the same methods.
 */
import type { JSONContent } from '@tiptap/core';
import type {
  Attachment,
  AttachmentKind,
  Collection,
  Note,
  NoteSource,
  NoteVersion,
  SearchFilters,
  SearchHit,
  SortKey,
  Template,
  VersionReason,
  VoiceRecording,
  Chat,
  ChatMessage,
  Chunk,
} from '../types';

export type VoiceSegment = VoiceRecording['transcript_json']['segments'][number];

export interface NewNoteInput {
  /** Pre-assigned id (imports resolve links between notes before creating them). */
  id?: string;
  title?: string;
  content_json?: JSONContent;
  source?: NoteSource;
  source_meta?: Record<string, unknown>;
  created_at?: string;
  updated_at?: string;
  collectionIds?: string[];
  /** Version reason recorded for the first snapshot (default: none for empty notes). */
  versionReason?: VersionReason;
}

export interface NotePatch {
  title?: string;
  content_json?: JSONContent;
}

export type PinKind = 'note' | 'collection';
export interface PinnedItem {
  kind: PinKind;
  id: string;
  title: string;
  pin_order: number;
}

export interface ListOptions {
  sort?: SortKey;
  collectionId?: string;
  ids?: string[];
}

export interface TrashContents {
  notes: Note[];
  collections: Collection[];
}

export interface VersionAuthor {
  id: string | null;
  label: string | null;
}

export interface NotesRepository {
  /** Set when a user signs in; new rows get this owner. */
  setOwner(ownerId: string | null, label?: string | null): Promise<void>;

  // Notes
  createNote(input?: NewNoteInput): Promise<Note>;
  getNote(id: string): Promise<Note | undefined>;
  updateNote(id: string, patch: NotePatch): Promise<Note>;
  listNotes(opts?: ListOptions): Promise<Note[]>;
  trashNotes(ids: string[]): Promise<void>;
  restoreNotes(ids: string[]): Promise<void>;
  deleteNotesForever(ids: string[]): Promise<void>;
  listTrash(): Promise<TrashContents>;
  /** Permanently deletes anything trashed more than 30 days before `now`. Returns the count. */
  purgeExpiredTrash(now?: Date): Promise<number>;

  // Versions
  recordVersion(noteId: string, reason: VersionReason): Promise<NoteVersion | null>;
  listVersions(noteId: string): Promise<NoteVersion[]>;
  restoreVersion(noteId: string, versionId: string): Promise<Note>;

  // Collections
  createCollection(name: string, description?: string): Promise<Collection>;
  getCollection(id: string): Promise<Collection | undefined>;
  findCollectionByName(name: string): Promise<Collection | undefined>;
  updateCollection(id: string, patch: { name?: string; description?: string }): Promise<Collection>;
  listCollections(sort?: SortKey): Promise<Collection[]>;
  trashCollections(ids: string[]): Promise<void>;
  restoreCollections(ids: string[]): Promise<void>;
  deleteCollectionsForever(ids: string[]): Promise<void>;
  addToCollection(noteIds: string[], collectionId: string): Promise<void>;
  removeFromCollection(noteIds: string[], collectionId: string): Promise<void>;
  collectionsForNote(noteId: string): Promise<Collection[]>;
  noteCountByCollection(): Promise<Record<string, number>>;

  // Links (@ mentions)
  backlinks(noteId: string): Promise<Note[]>;
  linksFrom(noteId: string): Promise<string[]>;

  // Pins
  setPinned(kind: PinKind, id: string, pinned: boolean): Promise<void>;
  listPinned(): Promise<PinnedItem[]>;
  reorderPinned(order: { kind: PinKind; id: string }[]): Promise<void>;

  // Templates
  ensureStarterTemplates(): Promise<void>;
  listTemplates(): Promise<Template[]>;
  getTemplate(id: string): Promise<Template | undefined>;
  createTemplate(name: string, content?: JSONContent): Promise<Template>;
  updateTemplate(id: string, patch: { name?: string; content_json?: JSONContent; collection_ids?: string[] }): Promise<Template>;
  deleteTemplate(id: string): Promise<void>;

  // Attachments
  addAttachment(noteId: string, file: Blob, name: string, kind?: AttachmentKind): Promise<Attachment>;
  getAttachment(id: string): Promise<Attachment | undefined>;
  getAttachmentBlob(id: string): Promise<Blob | undefined>;
  listAttachments(noteId: string): Promise<Attachment[]>;

  // Search
  searchTitles(query: string, limit?: number): Promise<Note[]>;
  search(query: string, filters?: SearchFilters): Promise<SearchHit[]>;

  // Voice transcripts (P1: imported from Mem exports; P2: Voice Mode)
  addVoiceRecording(noteId: string, input: { transcript: VoiceSegment[]; storage_path?: string | null; duration_s?: number | null }): Promise<VoiceRecording>;
  listVoiceRecordings(noteId: string): Promise<VoiceRecording[]>;

  // Phase 2: file understanding, embeddings, chat history, "About me"
  updateAttachment(id: string, patch: Partial<Pick<Attachment, 'status' | 'extracted_text' | 'page_count' | 'error'>>): Promise<void>;
  replaceChunks(
    noteId: string,
    attachmentId: string | null,
    chunks: { id: string; ordinal: number; text: string; page: number | null; content_hash: string; embedding: number[] }[],
  ): Promise<void>;
  liveChunks(): Promise<Chunk[]>;
  chunksForNote(noteId: string): Promise<Chunk[]>;
  createChat(model: string, title?: string): Promise<Chat>;
  getChat(id: string): Promise<Chat | undefined>;
  listChats(): Promise<Chat[]>;
  updateChat(id: string, patch: Partial<Pick<Chat, 'title' | 'model'>>): Promise<void>;
  deleteChat(id: string): Promise<void>;
  listChatMessages(chatId: string): Promise<ChatMessage[]>;
  putChatMessage(msg: Omit<ChatMessage, 'owner_id' | 'created_at' | 'updated_at'> & { created_at?: string }): Promise<ChatMessage>;
  getAboutMe(): Promise<Note | undefined>;
  setAboutMe(markdown: string): Promise<Note>;

  // Sync status
  pendingChangeCount(): Promise<number>;
}
