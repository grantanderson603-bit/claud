/**
 * Splits note text (and extracted PDF/image text) into overlapping chunks for
 * embeddings. Chunks follow paragraph boundaries where possible.
 */

export interface TextChunk {
  ordinal: number;
  text: string;
  page: number | null;
}

export const CHUNK_CHARS = 1200;
export const CHUNK_OVERLAP = 150;

export function chunkText(text: string, opts: { prefix?: string; page?: number | null; startOrdinal?: number; size?: number; overlap?: number } = {}): TextChunk[] {
  const size = opts.size ?? CHUNK_CHARS;
  const overlap = Math.min(opts.overlap ?? CHUNK_OVERLAP, Math.floor(size / 3));
  const clean = text.replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  const prefix = opts.prefix ? `${opts.prefix.trim()}\n` : '';
  if (!clean) return prefix.trim() ? [{ ordinal: opts.startOrdinal ?? 0, text: prefix.trim(), page: opts.page ?? null }] : [];
  const paras = clean.split(/\n{2,}/);
  const pieces: string[] = [];
  let current = '';
  const push = () => {
    if (current.trim()) pieces.push(current.trim());
    current = '';
  };
  for (const para of paras) {
    if (para.length > size) {
      push();
      // Hard-split very long paragraphs on sentence/word boundaries.
      let rest = para;
      while (rest.length > size) {
        let cut = rest.lastIndexOf('. ', size);
        if (cut < size / 2) cut = rest.lastIndexOf(' ', size);
        if (cut < size / 2) cut = size;
        pieces.push(rest.slice(0, cut + 1).trim());
        rest = rest.slice(Math.max(0, cut + 1 - overlap));
      }
      current = rest;
      continue;
    }
    if (current && current.length + para.length + 2 > size) {
      const tail = current.slice(-overlap);
      push();
      const cut = tail.indexOf(' ');
      current = (cut >= 0 ? tail.slice(cut + 1) : tail) + '\n\n';
    }
    current += (current && !current.endsWith('\n\n') ? '\n\n' : '') + para;
  }
  push();
  const start = opts.startOrdinal ?? 0;
  return pieces.map((t, i) => ({ ordinal: start + i, text: prefix + t, page: opts.page ?? null }));
}

/** Split extracted document text marked with "--- Page N ---" into per-page chunks. */
export function chunkPages(text: string, opts: { prefix?: string; startOrdinal?: number } = {}): TextChunk[] {
  const parts = text.split(/^--- Page (\d+) ---$/m);
  if (parts.length < 3) return chunkText(text, { prefix: opts.prefix, startOrdinal: opts.startOrdinal });
  const out: TextChunk[] = [];
  let ordinal = opts.startOrdinal ?? 0;
  if (parts[0].trim()) {
    const lead = chunkText(parts[0], { prefix: opts.prefix, startOrdinal: ordinal });
    out.push(...lead);
    ordinal += lead.length;
  }
  for (let i = 1; i < parts.length; i += 2) {
    const page = Number(parts[i]);
    const chunks = chunkText(parts[i + 1] ?? '', { prefix: opts.prefix, page, startOrdinal: ordinal });
    out.push(...chunks);
    ordinal += chunks.length;
  }
  return out;
}

/** Small, fast, stable string hash (FNV-1a, 64-bit as hex) for change detection. */
export function hashText(s: string): string {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193) >>> 0;
    h2 = Math.imul(h2 ^ c, 0x5bd1e995) >>> 0;
  }
  return h1.toString(16).padStart(8, '0') + h2.toString(16).padStart(8, '0');
}

/** Deterministic UUID-shaped id for a (note, attachment, ordinal) chunk slot. */
export function chunkId(noteId: string, attachmentId: string | null, ordinal: number): string {
  const h = hashText(`${noteId}|${attachmentId ?? ''}|${ordinal}`) + hashText(`${ordinal}|${attachmentId ?? ''}|${noteId}`);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-5${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
}

/** Rough token estimate (4 characters ≈ 1 token) used for chat context limits. */
export function estimateTokens(s: string): number {
  return Math.ceil(s.length / 4);
}
