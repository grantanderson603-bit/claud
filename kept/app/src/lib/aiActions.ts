'use client';
/**
 * Clean Up, Voice Mode and Auto-organize as user actions. Clean Up and Voice
 * produce a proposal the user reviews (blue = added, red = removed) and then
 * Accepts, Refines or Rejects. Accepting saves a version with its reason.
 */
import { useSyncExternalStore } from 'react';
import { runtime } from './runtime';
import { fromMarkdown } from './content';
import { AiError } from './ai/errors';
import { LIMITS } from './ai/config';
import type { VoiceMode, VoiceResponse, VoiceSegmentOut } from './ai/protocol';
import { toast } from '@/state/ui';

export type ReviewKind = 'cleanup' | 'voice';

export type Review =
  | { noteId: string; kind: 'voice'; phase: 'recording'; mode: VoiceMode }
  | { noteId: string; kind: ReviewKind; phase: 'working'; label: string }
  | {
      noteId: string;
      kind: ReviewKind;
      phase: 'review';
      base: { title: string; markdown: string };
      proposal: { title: string; markdown: string };
      intent?: VoiceResponse['intent'];
      transcript?: VoiceSegmentOut[];
      audio?: Blob | null;
      durationS?: number | null;
      organizeAfter?: boolean;
      mode?: VoiceMode;
    }
  | { noteId: string; kind: ReviewKind; phase: 'error'; message: string; code: string };

let reviews: Record<string, Review> = {};
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function setReview(noteId: string, r: Review | null) {
  const next = { ...reviews };
  if (r) next[noteId] = r;
  else delete next[noteId];
  reviews = next;
  emit();
}

export function getReview(noteId: string): Review | undefined {
  return reviews[noteId];
}

export function useReview(noteId: string): Review | undefined {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => reviews[noteId],
    () => undefined,
  );
}

function errorText(e: unknown): { code: string; message: string } {
  if (e instanceof AiError) return { code: e.code, message: e.message };
  return { code: 'upstream', message: e instanceof Error ? e.message : String(e) };
}

async function noteBase(noteId: string) {
  const note = await runtime().repo.getNote(noteId);
  if (!note) throw new AiError('bad-request', 'This note no longer exists.');
  return { note, base: { title: note.title, markdown: note.content_md } };
}

// ───────────────────────────── Clean Up ─────────────────────────────

export async function startCleanUp(noteId: string, opts: { organizeAfter?: boolean } = {}): Promise<void> {
  const { ai } = runtime();
  try {
    const { base } = await noteBase(noteId);
    if (!base.markdown.trim()) {
      toast('Clean Up works on a note with some content.');
      return;
    }
    setReview(noteId, { noteId, kind: 'cleanup', phase: 'working', label: 'Cleaning up…' });
    const res = await ai.cleanUp({ title: base.title, markdown: base.markdown });
    setReview(noteId, { noteId, kind: 'cleanup', phase: 'review', base, proposal: { title: base.title, markdown: res.markdown }, organizeAfter: opts.organizeAfter });
  } catch (e) {
    setReview(noteId, { noteId, kind: 'cleanup', phase: 'error', ...errorText(e) });
  }
}

// ───────────────────────────── Voice ─────────────────────────────

export function startVoice(noteId: string, mode: VoiceMode = 'existing'): void {
  const r = reviews[noteId];
  if (r && (r.phase === 'working' || r.phase === 'recording')) return;
  setReview(noteId, { noteId, kind: 'voice', phase: 'recording', mode });
}

export async function finishRecording(noteId: string, audio: Blob, durationS: number): Promise<void> {
  const { ai } = runtime();
  try {
    const { base } = await noteBase(noteId);
    const empty = !base.title.trim() && !base.markdown.trim();
    const mode: VoiceMode = empty ? 'new' : 'existing';
    setReview(noteId, { noteId, kind: 'voice', phase: 'working', label: 'Transcribing and writing your note…' });
    const res = await ai.voice(audio, { mode, note: empty ? null : base });
    setReview(noteId, {
      noteId,
      kind: 'voice',
      phase: 'review',
      base,
      proposal: { title: base.title || res.title, markdown: res.markdown },
      intent: res.intent,
      transcript: res.transcript,
      audio,
      durationS,
      mode,
    });
  } catch (e) {
    setReview(noteId, { noteId, kind: 'voice', phase: 'error', ...errorText(e) });
  }
}

/** "Incorporate into note" / "Refine note with transcript" from an attached recording. */
export async function voiceFromTranscript(noteId: string, transcript: VoiceSegmentOut[], mode: 'incorporate' | 'refine', instructions?: string): Promise<void> {
  const { ai } = runtime();
  try {
    const { base } = await noteBase(noteId);
    setReview(noteId, { noteId, kind: 'voice', phase: 'working', label: mode === 'incorporate' ? 'Adding details from the transcript…' : 'Refining with the transcript…' });
    const res = await ai.voice(null, { mode, note: base, transcript, instructions });
    setReview(noteId, {
      noteId,
      kind: 'voice',
      phase: 'review',
      base,
      proposal: { title: base.title || res.title, markdown: res.markdown },
      intent: res.intent,
      transcript,
      audio: null,
      mode,
    });
  } catch (e) {
    setReview(noteId, { noteId, kind: 'voice', phase: 'error', ...errorText(e) });
  }
}

// ───────────────────────────── review actions ─────────────────────────────

export async function refineReview(noteId: string, instructions: string): Promise<void> {
  const r = reviews[noteId];
  if (!r || r.phase !== 'review') return;
  const { ai } = runtime();
  setReview(noteId, { noteId, kind: r.kind, phase: 'working', label: 'Refining…' });
  try {
    if (r.kind === 'cleanup') {
      const res = await ai.cleanUp({ title: r.base.title, markdown: r.base.markdown, instructions, previous: r.proposal.markdown });
      setReview(noteId, { ...r, proposal: { ...r.proposal, markdown: res.markdown } });
    } else {
      const res = await ai.voice(null, {
        mode: 'refine',
        note: r.base.title || r.base.markdown ? r.base : null,
        transcript: r.transcript,
        instructions,
        previous: r.proposal,
      });
      setReview(noteId, { ...r, proposal: { title: r.base.title || res.title, markdown: res.markdown }, intent: res.intent });
    }
  } catch (e) {
    setReview(noteId, { ...r });
    toast(errorText(e).message, { tone: 'error', ms: 9000 });
  }
}

export function rejectReview(noteId: string): void {
  setReview(noteId, null);
}

export async function acceptReview(noteId: string): Promise<boolean> {
  const r = reviews[noteId];
  if (!r || r.phase !== 'review') return false;
  const { repo } = runtime();
  await repo.recordVersion(noteId, 'edit');
  await repo.updateNote(noteId, { content_json: fromMarkdown(r.proposal.markdown), title: r.proposal.title });
  await repo.recordVersion(noteId, r.kind === 'cleanup' ? 'cleanup' : 'voice');
  if (r.kind === 'voice' && r.transcript?.length && r.audio !== undefined && r.mode !== 'incorporate' && r.mode !== 'refine') {
    let storagePath: string | null = null;
    if (r.audio) {
      const stamp = new Date().toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' }).replace(/[/:]/g, '-');
      const ext = r.audio.type.includes('mp4') ? 'm4a' : r.audio.type.includes('mpeg') ? 'mp3' : 'webm';
      const att = await repo.addAttachment(noteId, r.audio, `Voice recording ${stamp}.${ext}`, 'audio');
      storagePath = `attachment:${att.id}`;
    }
    await repo.addVoiceRecording(noteId, { transcript: r.transcript, storage_path: storagePath, duration_s: r.durationS ?? null });
  }
  setReview(noteId, null);
  toast(r.kind === 'cleanup' ? 'Clean Up applied. The previous text is in version history.' : 'Voice note saved.');
  if (r.kind === 'cleanup' && r.organizeAfter) await autoOrganize([noteId]);
  return true;
}

// ───────────────────────────── Auto-organize ─────────────────────────────

export async function autoOrganize(noteIds: string[]): Promise<void> {
  const { repo, ai } = runtime();
  if (!noteIds.length) return;
  toast(noteIds.length === 1 ? 'Auto-organizing…' : `Auto-organizing ${noteIds.length} notes…`, { ms: 2500 });
  try {
    const added = new Map<string, number>();
    const created = new Set<string>();
    for (let i = 0; i < noteIds.length; i += LIMITS.organizeBatch) {
      const batch = await repo.listNotes({ ids: noteIds.slice(i, i + LIMITS.organizeBatch) });
      const cols = await repo.listCollections();
      const notes = await Promise.all(
        batch.map(async (n) => ({
          id: n.id,
          title: n.title,
          text: n.content_md.slice(0, LIMITS.organizeNoteChars),
          collections: (await repo.collectionsForNote(n.id)).map((c) => c.name),
        })),
      );
      const { assignments } = await ai.autoOrganize({ notes, collections: cols.map((c) => ({ name: c.name, description: c.description })) });
      for (const a of assignments) {
        for (const name of a.collections) {
          let c = await repo.findCollectionByName(name);
          if (!c) {
            c = await repo.createCollection(name);
            created.add(c.name);
          }
          await repo.addToCollection([a.noteId], c.id);
          added.set(c.name, (added.get(c.name) ?? 0) + 1);
        }
      }
    }
    if (!added.size) toast('Auto-organize found no better collections for this.');
    else {
      const names = [...added.keys()].map((n) => (created.has(n) ? `${n} (new)` : n)).join(', ');
      toast(noteIds.length === 1 ? `Added to ${names}.` : `Organized ${noteIds.length} notes into ${names}.`, { ms: 7000 });
    }
  } catch (e) {
    toast(errorText(e).message, { tone: 'error', ms: 9000 });
  }
}

/** A plain toast for AI errors (used by buttons when AI isn't available). */
export function aiUnavailable(): boolean {
  const { ai } = runtime();
  if (ai.available) return false;
  toast(ai.message ?? 'AI isn’t available.', { tone: 'error', ms: 9000 });
  return true;
}
