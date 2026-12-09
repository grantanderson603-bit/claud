/**
 * Parsing model output (pure functions, unit-tested).
 */
import type { OrganizeAssignment, UnderstandResponse, VoiceResponse, VoiceSegmentOut } from './protocol';

/** Strip a wrapping ``` fence the model sometimes adds around a whole answer. */
export function stripFence(s: string): string {
  const t = s.trim();
  const m = /^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/i.exec(t);
  return (m ? m[1] : t).trim();
}

/** Clean Up output: the body only (drop a repeated "# Title" first line). */
export function parseCleanUp(raw: string, title: string): string {
  let md = stripFence(raw);
  const first = /^#\s+(.+)\n+/.exec(md);
  if (first && title && first[1].trim().toLowerCase() === title.trim().toLowerCase()) md = md.slice(first[0].length);
  return md.trim() + '\n';
}

/** Keep only assignments for known notes; dedupe names; drop collections the note is already in. */
export function normalizeAssignments(
  raw: unknown,
  notes: { id: string; collections: string[] }[],
): OrganizeAssignment[] {
  const list = (raw as { assignments?: unknown })?.assignments ?? raw;
  if (!Array.isArray(list)) return [];
  const byId = new Map(notes.map((n) => [n.id, n]));
  const out: OrganizeAssignment[] = [];
  for (const item of list) {
    const a = item as { noteId?: unknown; note_id?: unknown; collections?: unknown };
    const id = String(a.noteId ?? a.note_id ?? '');
    const note = byId.get(id);
    if (!note || !Array.isArray(a.collections)) continue;
    const already = new Set(note.collections.map((c) => c.toLowerCase()));
    const seen = new Set<string>();
    const cols = a.collections
      .map((c) => String(c).replace(/^#/, '').trim())
      .filter((c) => c && c.length <= 60 && !already.has(c.toLowerCase()) && !seen.has(c.toLowerCase()) && seen.add(c.toLowerCase()));
    out.push({ noteId: id, collections: cols.slice(0, 3) });
  }
  return out;
}

/** "--- Page N ---" text from the model → normalized text, page count and summary. */
export function parseUnderstanding(kind: 'image' | 'pdf', raw: string): UnderstandResponse {
  const text = stripFence(raw);
  if (kind === 'image') return { kind, text, pageCount: null, summary: null };
  const countMatch = /---\s*Page count:\s*(\d+)\s*---/i.exec(text);
  let body = text.replace(/---\s*Page count:\s*\d+\s*---/i, '').trim();
  let summary: string | null = null;
  const sumIdx = body.search(/---\s*Summary of remaining pages\s*---/i);
  if (sumIdx >= 0) {
    summary = body.slice(sumIdx).replace(/---\s*Summary of remaining pages\s*---/i, '').trim() || null;
    body = body.slice(0, sumIdx).trim();
  }
  // Normalize "--- Page 3 ---" / "Page 3:" variants to the canonical marker.
  body = body.replace(/^\s*-{2,}\s*Page\s+(\d+)\s*-{2,}\s*$/gim, '--- Page $1 ---');
  const pages = [...body.matchAll(/^--- Page (\d+) ---$/gm)].map((m) => Number(m[1]));
  const pageCount = countMatch ? Number(countMatch[1]) : pages.length ? Math.max(...pages) : null;
  return { kind, text: body + (summary ? `\n\n--- Summary of remaining pages ---\n${summary}` : ''), pageCount, summary };
}

export function normalizeSegments(raw: unknown): VoiceSegmentOut[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((s) => {
      const r = s as Record<string, unknown>;
      return {
        speaker: String(r.speaker ?? 'Speaker 1').trim() || 'Speaker 1',
        start: Number(r.start ?? 0) || 0,
        end: Number(r.end ?? r.start ?? 0) || 0,
        text: String(r.text ?? '').trim(),
      };
    })
    .filter((s) => s.text);
}

export function normalizeVoice(raw: unknown, fallbackTitle: string, keepTranscript?: VoiceSegmentOut[]): VoiceResponse {
  const r = (raw ?? {}) as Record<string, unknown>;
  const intent = r.intent === 'meeting' || r.intent === 'edit' ? r.intent : 'brain-dump';
  const transcript = keepTranscript?.length ? keepTranscript : normalizeSegments(r.transcript);
  let markdown = stripFence(String(r.markdown ?? ''));
  const title = String(r.title ?? '').trim() || fallbackTitle || firstWords(transcript);
  const first = /^#\s+(.+)\n+/.exec(markdown);
  if (first && first[1].trim().toLowerCase() === title.toLowerCase()) markdown = markdown.slice(first[0].length);
  return { intent, title, markdown: markdown.trim() + '\n', transcript };
}

function firstWords(t: VoiceSegmentOut[]): string {
  const words = t.map((s) => s.text).join(' ').split(/\s+/).slice(0, 6).join(' ');
  return words ? words.replace(/[.,;:!?]+$/, '') : 'Voice note';
}

export interface Citation {
  kind: 'note' | 'attachment';
  id: string;
  page: number | null;
  label: string;
}

/** Find kept: citations in assistant Markdown. */
export function parseCitations(markdown: string): Citation[] {
  const out: Citation[] = [];
  const seen = new Set<string>();
  for (const m of markdown.matchAll(/\[([^\]]+)\]\(kept:(note|attachment)\/([\w-]+)(?:#page=(\d+))?\)/g)) {
    const key = `${m[2]}:${m[3]}:${m[4] ?? ''}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ kind: m[2] as Citation['kind'], id: m[3], page: m[4] ? Number(m[4]) : null, label: m[1] });
  }
  return out;
}
