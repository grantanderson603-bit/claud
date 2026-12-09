/**
 * Deep Search and Heads Up on top of the local embeddings.
 */
import type { DexieNotesRepository } from '../repo/dexieRepository';
import type { AiService } from './AiService';
import { noteIndexText, type VectorCache } from './indexer';
import { hashText } from './chunking';
import { cosine, mean } from './vector';
import type { Attachment, Chunk, Collection, Note } from '../types';

export interface SemanticHit {
  note: Note;
  chunk: Chunk;
  score: number;
  attachment: Attachment | null;
}

export interface SemanticFilters {
  collectionId?: string | null;
  from?: string | null;
  to?: string | null;
  excludeNoteIds?: string[];
}

/** Minimum cosine similarity for a match to count (Gemini embeddings, 1536-d). */
export const MIN_SCORE = 0.55;

export async function rankChunks(
  repo: DexieNotesRepository,
  chunks: Chunk[],
  vector: number[],
  opts: SemanticFilters & { limit?: number; perNote?: number; minScore?: number } = {},
): Promise<SemanticHit[]> {
  const min = opts.minScore ?? MIN_SCORE;
  const scored = chunks
    .filter((c) => c.embedding.length === vector.length)
    .map((c) => ({ c, s: cosine(c.embedding, vector) }))
    .filter((x) => x.s >= min)
    .sort((a, b) => b.s - a.s);
  const exclude = new Set(opts.excludeNoteIds ?? []);
  let allowed: Set<string> | null = null;
  if (opts.collectionId) allowed = new Set((await repo.listNotes({ collectionId: opts.collectionId })).map((n) => n.id));
  const perNote = opts.perNote ?? 1;
  const counts = new Map<string, number>();
  const notes = new Map<string, Note | null>();
  const out: SemanticHit[] = [];
  for (const { c, s } of scored) {
    if (exclude.has(c.note_id) || (allowed && !allowed.has(c.note_id))) continue;
    if ((counts.get(c.note_id) ?? 0) >= perNote) continue;
    if (!notes.has(c.note_id)) notes.set(c.note_id, (await repo.getNote(c.note_id)) ?? null);
    const note = notes.get(c.note_id);
    if (!note || note.trashed_at) continue;
    const day = note.updated_at.slice(0, 10);
    if (opts.from && day < opts.from) continue;
    if (opts.to && day > opts.to) continue;
    counts.set(c.note_id, (counts.get(c.note_id) ?? 0) + 1);
    out.push({ note, chunk: c, score: s, attachment: c.attachment_id ? ((await repo.getAttachment(c.attachment_id)) ?? null) : null });
    if (out.length >= (opts.limit ?? 12)) break;
  }
  return out;
}

export async function deepSearch(
  repo: DexieNotesRepository,
  ai: AiService,
  cache: VectorCache,
  query: string,
  opts: SemanticFilters & { limit?: number; perNote?: number } = {},
): Promise<SemanticHit[]> {
  if (!query.trim()) return [];
  const [vector] = await ai.embed([query]);
  return rankChunks(repo, await cache.all(), vector, { perNote: 2, ...opts });
}

// ───────────────────────────── Heads Up ─────────────────────────────

const MEETING_WORDS = /\b(meeting|1:1|1-1|one[- ]on[- ]one|sync|standup|stand-up|call|interview|retro|kickoff|kick-off|check[- ]in|attendees|agenda|minutes)\b/i;

export function isMeetingLike(n: Pick<Note, 'title' | 'content_md' | 'source'>): boolean {
  return n.source === 'voice' || MEETING_WORDS.test(n.title) || /^\s*\**(attendees|participants)\**\s*:/im.test(n.content_md);
}

/** "1:1 with Sam — Monday, March 3" → "1:1 with sam" (dates, numbers and punctuation removed). */
export function seriesKey(title: string): string {
  return title
    .toLowerCase()
    .replace(/\b1\s*[:-]\s*1\b/g, '\u0001') // keep "1:1" through the number stripping
    .replace(/\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b/g, ' ')
    .replace(/\b(jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\b/g, ' ')
    .replace(/\b\d{1,4}([/.-]\d{1,4}){0,2}(st|nd|rd|th)?\b/g, ' ')
    .replace(/[—–\-,|•()[\]]+/g, ' ')
    .replace(/\u0001/g, '1:1')
    .replace(/\s+/g, ' ')
    .trim();
}

/** People named in a meeting note: "with X", "Attendees: A, B", @mentions. */
export function extractPeople(n: Pick<Note, 'title' | 'content_md'>): string[] {
  const out = new Set<string>();
  const add = (s: string) => {
    const name = s.replace(/[*_`]/g, '').trim();
    if (name && name.length <= 40 && /^[A-Z]/.test(name)) out.add(name.toLowerCase());
  };
  const withRe = /\b(?:with|w\/)\s+([A-Z][\w'-]+(?:\s+[A-Z][\w'-]+)?)/g;
  for (const m of n.title.matchAll(withRe)) add(m[1]);
  for (const m of n.content_md.matchAll(/^\s*\**(?:attendees|participants|with)\**\s*:\s*\**(.+)$/gim)) {
    for (const part of m[1].split(/,|;|\band\b|&/)) add(part.replace(/\(.*?\)/g, ''));
  }
  for (const m of n.content_md.matchAll(/\[([A-Z][\w' -]{1,30})\]\(kept:note\//g)) add(m[1]);
  return [...out];
}

/** Past meetings with the same person or recurring series, newest first. */
export function meetingTimeline(current: Pick<Note, 'id' | 'title' | 'content_md' | 'source'>, notes: Note[], limit = 8): Note[] {
  const key = seriesKey(current.title);
  const people = new Set(extractPeople(current));
  if (!key && !people.size) return [];
  return notes
    .filter((n) => n.id !== current.id && !n.trashed_at && isMeetingLike(n))
    .filter((n) => (key.length >= 4 && seriesKey(n.title) === key) || extractPeople(n).some((p) => people.has(p)))
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .slice(0, limit);
}

export interface HeadsUpResult {
  timeline: Note[];
  related: { note: Note; score: number; snippet: string }[];
  collections: { collection: Collection; score: number }[];
}

/**
 * Heads Up for a note: meeting timeline (heuristic), related notes (embedding
 * similarity of the current text — works on new, unsaved-to-index notes too)
 * and related collections (where the related notes live).
 */
export async function headsUp(
  repo: DexieNotesRepository,
  ai: AiService,
  cache: VectorCache,
  note: Note,
  liveText: string,
): Promise<HeadsUpResult> {
  const all = await repo.listNotes();
  const timeline = meetingTimeline(note, all);
  let related: HeadsUpResult['related'] = [];
  const text = liveText.trim();
  if (text.length >= 12) {
    // Reuse stored embeddings when the note hasn't changed since it was indexed; otherwise embed what's on screen.
    const own = (await repo.chunksForNote(note.id)).filter((c) => !c.attachment_id && c.embedding.length);
    const upToDate = own.length > 0 && text === noteIndexText(note) && own.every((c) => c.content_hash === hashText(text));
    const vector = upToDate ? mean(own.map((c) => c.embedding)) : (await ai.embed([text.slice(0, 6000)]))[0];
    const hits = await rankChunks(repo, await cache.all(), vector, { excludeNoteIds: [note.id, ...timeline.map((t) => t.id)], limit: 8, perNote: 1, minScore: 0.6 });
    related = hits.map((h) => ({ note: h.note, score: h.score, snippet: h.chunk.text.split('\n').slice(1).join(' ').slice(0, 140) }));
  }
  const scores = new Map<string, number>();
  for (const r of [...related, ...timeline.map((n) => ({ note: n, score: 0.7 }))]) {
    for (const c of await repo.collectionsForNote(r.note.id)) scores.set(c.id, (scores.get(c.id) ?? 0) + r.score);
  }
  const mine = new Set((await repo.collectionsForNote(note.id)).map((c) => c.id));
  const collections: HeadsUpResult['collections'] = [];
  for (const [id, score] of [...scores.entries()].sort((a, b) => b[1] - a[1])) {
    if (mine.has(id)) continue;
    const c = await repo.getCollection(id);
    if (c && !c.trashed_at) collections.push({ collection: c, score });
    if (collections.length >= 5) break;
  }
  return { timeline, related, collections };
}
