/**
 * Background work for AI features, run in the browser:
 *  1. Understand new images and PDFs (status processing → understood / error).
 *  2. Embed notes and understood files into chunks (only what changed).
 * Chunks live in IndexedDB (Deep Search works in local-only mode) and sync to
 * Supabase's `chunks` table when sync is configured.
 */
import type { DexieNotesRepository } from '../repo/dexieRepository';
import type { AiService } from './AiService';
import { AiError } from './errors';
import { LIMITS } from './config';
import { chunkId, chunkPages, chunkText, hashText } from './chunking';
import { docText } from '../content';
import type { Attachment, Chunk, Note } from '../types';

export interface IndexerStatus {
  state: 'idle' | 'working' | 'paused' | 'error';
  /** Notes/files still waiting to be indexed. */
  pending: number;
  message: string | null;
}

export type SignedUrlFn = (a: Attachment) => Promise<string | null>;

export function noteIndexText(n: Pick<Note, 'title' | 'content_json'>): string {
  const body = docText(n.content_json);
  return `${n.title || 'Untitled'}\n\n${body}`.trim();
}

export class Indexer {
  status: IndexerStatus = { state: 'idle', pending: 0, message: null };
  private listeners = new Set<(s: IndexerStatus) => void>();
  private timer: ReturnType<typeof setInterval> | null = null;
  private running: Promise<void> | null = null;
  /** key ("n:<noteId>" / "a:<attachmentId>") → content hash already embedded. */
  private known: Map<string, string> | null = null;
  private failures = new Map<string, number>();
  /** Bumped whenever chunks change, so vector caches know to reload. */
  version = 0;

  constructor(
    private readonly repo: DexieNotesRepository,
    private readonly ai: AiService,
    private readonly signedUrl: SignedUrlFn = async () => null,
  ) {}

  subscribe(fn: (s: IndexerStatus) => void): () => void {
    this.listeners.add(fn);
    fn(this.status);
    return () => this.listeners.delete(fn);
  }

  private set(patch: Partial<IndexerStatus>) {
    this.status = { ...this.status, ...patch };
    this.listeners.forEach((l) => l(this.status));
  }

  start(intervalMs = 6000): void {
    if (this.timer || !this.ai.available) return;
    this.timer = setInterval(() => void this.runOnce(), intervalMs);
    void this.runOnce();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  runOnce(): Promise<void> {
    if (this.running) return this.running;
    this.running = this.work().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** Run until nothing is left (tests, "index now"). */
  async drain(maxRounds = 50): Promise<void> {
    for (let i = 0; i < maxRounds; i++) {
      await this.runOnce();
      if (this.status.pending === 0 || this.status.state === 'error' || this.status.state === 'paused') return;
    }
  }

  private async loadKnown(): Promise<Map<string, string>> {
    if (this.known) return this.known;
    const map = new Map<string, string>();
    await this.repo.db.chunks.each((c) => {
      if (c.deleted) return;
      map.set(c.attachment_id ? `a:${c.attachment_id}` : `n:${c.note_id}`, c.content_hash);
    });
    this.known = map;
    return map;
  }

  private async work(): Promise<void> {
    if (!this.ai.available) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      this.set({ state: 'paused', message: 'Offline — indexing resumes when you’re back online.' });
      return;
    }
    try {
      const didFile = await this.understandOne();
      const pending = await this.embedChanged();
      this.set({ state: pending || didFile ? 'working' : 'idle', pending, message: null });
    } catch (e) {
      const err = e instanceof AiError ? e : new AiError('upstream', String((e as Error)?.message ?? e));
      this.set({ state: err.code === 'offline' ? 'paused' : 'error', message: err.message });
    }
  }

  // ───────────── PDF & image understanding ─────────────

  private async understandOne(): Promise<boolean> {
    const queue = await this.repo.db.attachments.filter((a) => a.status === 'processing' && (a.kind === 'image' || a.kind === 'pdf')).toArray();
    for (const a of queue) {
      const note = await this.repo.getNote(a.note_id);
      if (!note) continue;
      const blob = await this.repo.getAttachmentBlob(a.id);
      let url: string | null = null;
      if (!blob || a.bytes > LIMITS.directUploadBytes) url = await this.signedUrl(a);
      if (!blob && !url) continue; // file not on this device yet
      if (a.bytes > LIMITS.maxFileBytes) {
        await this.repo.updateAttachment(a.id, { status: 'error', error: 'Files over 25 MB can’t be understood.' });
        return true;
      }
      if (!url && a.bytes > LIMITS.directUploadBytes) {
        await this.repo.updateAttachment(a.id, {
          status: 'error',
          error: 'Files over 4 MB are read from cloud storage — set up Supabase sync to have this file understood.',
        });
        return true;
      }
      try {
        const res = await this.ai.understand({ name: a.name, mime: a.mime, blob: url ? undefined : blob, url: url ?? undefined });
        await this.repo.updateAttachment(a.id, { status: 'understood', extracted_text: res.text, page_count: res.pageCount, error: null });
      } catch (e) {
        if (e instanceof AiError && (e.code === 'offline' || e.code === 'rate-limited' || e.code === 'not-configured')) throw e;
        const n = (this.failures.get(a.id) ?? 0) + 1;
        this.failures.set(a.id, n);
        if (n >= 2) await this.repo.updateAttachment(a.id, { status: 'error', error: e instanceof Error ? e.message : String(e) });
      }
      return true; // one file per round keeps the UI responsive
    }
    return false;
  }

  // ───────────── Embeddings ─────────────

  private async embedChanged(): Promise<number> {
    const known = await this.loadKnown();
    type Job = { key: string; noteId: string; attachmentId: string | null; hash: string; chunks: ReturnType<typeof chunkText> };
    const jobs: Job[] = [];
    const notes = await this.repo.db.notes.filter((n) => !n.trashed_at).toArray();
    for (const n of notes) {
      const text = noteIndexText(n);
      const hash = hashText(text);
      const key = `n:${n.id}`;
      if (known.get(key) === hash) continue;
      // Another device may already have synced up-to-date chunks.
      const existing = (await this.repo.chunksForNote(n.id)).filter((c) => !c.attachment_id);
      if (existing.length && existing.every((c) => c.content_hash === hash)) {
        known.set(key, hash);
        continue;
      }
      jobs.push({ key, noteId: n.id, attachmentId: null, hash, chunks: chunkText(docText(n.content_json), { prefix: n.title || 'Untitled' }) });
    }
    const files = await this.repo.db.attachments.filter((a) => a.status === 'understood' && !!a.extracted_text).toArray();
    const liveNotes = new Map(notes.map((n) => [n.id, n]));
    for (const a of files) {
      const note = liveNotes.get(a.note_id);
      if (!note) continue;
      const hash = hashText(a.extracted_text!);
      const key = `a:${a.id}`;
      if (known.get(key) === hash) continue;
      const prefix = `${a.name} (in “${note.title || 'Untitled'}”)`;
      jobs.push({
        key,
        noteId: a.note_id,
        attachmentId: a.id,
        hash,
        chunks: a.kind === 'pdf' ? chunkPages(a.extracted_text!, { prefix }) : chunkText(a.extracted_text!, { prefix }),
      });
    }
    if (!jobs.length) return 0;

    // Embed as many whole jobs as fit in one batch.
    const batch: Job[] = [];
    let count = 0;
    for (const j of jobs) {
      if (batch.length && count + j.chunks.length > LIMITS.embedBatch) break;
      batch.push(j);
      count += j.chunks.length;
    }
    const texts = batch.flatMap((j) => j.chunks.map((c) => c.text));
    const vectors = texts.length ? await this.ai.embed(texts) : [];
    let k = 0;
    for (const j of batch) {
      const rows = j.chunks.map((c) => ({
        id: chunkId(j.noteId, j.attachmentId, c.ordinal),
        ordinal: c.ordinal,
        text: c.text,
        page: c.page,
        content_hash: j.hash,
        embedding: vectors[k++] ?? [],
      }));
      await this.repo.replaceChunks(j.noteId, j.attachmentId, rows);
      known.set(j.key, j.hash);
    }
    this.version++;
    return jobs.length - batch.length;
  }
}

/** In-memory copy of all embeddings for fast cosine search; reloads when the indexer writes. */
export class VectorCache {
  private chunks: Chunk[] | null = null;
  private loadedVersion = -1;
  private loadedAt = 0;

  constructor(
    private readonly repo: DexieNotesRepository,
    private readonly indexer: Indexer | null,
  ) {}

  async all(): Promise<Chunk[]> {
    const v = this.indexer?.version ?? 0;
    if (!this.chunks || v !== this.loadedVersion || Date.now() - this.loadedAt > 60_000) {
      this.chunks = await this.repo.liveChunks();
      this.loadedVersion = v;
      this.loadedAt = Date.now();
    }
    return this.chunks;
  }

  invalidate(): void {
    this.chunks = null;
  }
}
