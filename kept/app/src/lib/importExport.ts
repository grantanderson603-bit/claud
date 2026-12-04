/**
 * Import Markdown / text files and Mem export ZIPs; export the whole library as
 * a ZIP with the same layout (notes/, collections/, attachments/).
 */
import JSZip from 'jszip';
import type { JSONContent } from '@tiptap/core';
import { DexieNotesRepository, guessMime, kindFromMime } from './repo/dexieRepository';
import { uuid } from './repo/db';
import type { VoiceSegment } from './repo/NotesRepository';
import { fromMarkdown, toMarkdown, walk } from './content';
import { COLLECTION_TAG, FILE_ATTACHMENT, NOTE_MENTION } from './editor/extensions';

export const IMPORT_BATCH_LIMIT = 1000;

export interface ImportResult {
  noteIds: string[];
  collectionIds: string[];
  attachmentCount: number;
  skipped: string[];
  report: string | null;
}

export interface InputFile {
  name: string;
  /** Path inside a folder or ZIP, if any. */
  path?: string;
  lastModified?: number;
  text(): Promise<string>;
  blob(): Promise<Blob>;
}

// ───────────────────────────── front matter ─────────────────────────────

export interface FrontMatter {
  [key: string]: string | string[];
}

export function parseFrontMatter(src: string): { meta: FrontMatter; body: string } {
  const text = src.replace(/^﻿/, '').replace(/\r\n?/g, '\n');
  const m = /^---\n([\s\S]*?)\n---\n?/.exec(text);
  if (!m) return { meta: {}, body: text };
  const meta: FrontMatter = {};
  let listKey: string | null = null;
  for (const line of m[1].split('\n')) {
    const item = /^\s*-\s+(.*)$/.exec(line);
    if (item && listKey) {
      const arr = (meta[listKey] as string[]) ?? [];
      arr.push(unquote(item[1]));
      meta[listKey] = arr;
      continue;
    }
    const kv = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(line);
    if (!kv) continue;
    const key = kv[1].toLowerCase();
    const value = kv[2].trim();
    if (value === '') {
      listKey = key;
      meta[key] = [];
    } else if (value.startsWith('[') && value.endsWith(']')) {
      listKey = null;
      meta[key] = value
        .slice(1, -1)
        .split(',')
        .map((s) => unquote(s.trim()))
        .filter(Boolean);
    } else {
      listKey = null;
      meta[key] = unquote(value);
    }
  }
  return { meta, body: text.slice(m[0].length) };
}

function unquote(s: string): string {
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) return t.slice(1, -1);
  return t;
}

function metaString(meta: FrontMatter, ...keys: string[]): string | null {
  for (const k of keys) {
    const v = meta[k];
    if (typeof v === 'string' && v) return v;
  }
  return null;
}

function metaList(meta: FrontMatter, ...keys: string[]): string[] {
  const out: string[] = [];
  for (const k of keys) {
    const v = meta[k];
    if (Array.isArray(v)) out.push(...v);
    else if (typeof v === 'string' && v) out.push(...v.split(',').map((s) => s.trim()));
  }
  return out.map((s) => s.replace(/^#/, '')).filter(Boolean);
}

function toIso(v: string | null): string | null {
  if (!v) return null;
  const d = new Date(v);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

function baseName(path: string): string {
  return (path.split('/').pop() ?? path).replace(/\.(md|markdown|txt)$/i, '');
}

/** Title: front matter, else a leading `# Heading` (removed from the body), else the file name. */
export function extractTitle(meta: FrontMatter, body: string, fileName: string): { title: string; body: string } {
  const fm = metaString(meta, 'title', 'name');
  if (fm) {
    const h = /^\s*#\s+(.+)\n?/.exec(body);
    if (h && h[1].trim() === fm.trim()) return { title: fm, body: body.slice(h[0].length) };
    return { title: fm, body };
  }
  const h = /^\s*#\s+(.+)\n?/.exec(body);
  if (h) return { title: h[1].trim(), body: body.slice(h[0].length) };
  return { title: baseName(fileName), body };
}

// ───────────────────────────── paths ─────────────────────────────

function normalizePath(path: string): string {
  const parts: string[] = [];
  for (const p of path.split('/')) {
    if (!p || p === '.') continue;
    if (p === '..') parts.pop();
    else parts.push(p);
  }
  return parts.join('/');
}

function resolveLink(fromPath: string, target: string): string {
  let t = target.trim().replace(/^<|>$/g, '').split('#')[0].split('?')[0];
  try {
    t = decodeURIComponent(t);
  } catch {
    /* keep raw */
  }
  if (/^[a-z]+:/i.test(t)) return '';
  const dir = fromPath.includes('/') ? fromPath.slice(0, fromPath.lastIndexOf('/')) : '';
  return normalizePath(t.startsWith('/') ? t : `${dir}/${t}`);
}

const LINK_RE = /(!?)\[([^\]]*)\]\(([^)\s]+(?:\s+"[^"]*")?)\)/g;
const WIKI_RE = /\[\[([^\]|#]+)(?:#[^\]|]*)?(?:\|([^\]]+))?\]\]/g;

// ───────────────────────────── transcripts ─────────────────────────────

export function parseTranscript(text: string): VoiceSegment[] {
  const segs: VoiceSegment[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim().replace(/^[-*]\s+/, '').replace(/\*\*/g, '');
    if (!line || line.startsWith('#')) continue;
    const m = /^(?:\[?(\d{1,2}:\d{2}(?::\d{2})?)\]?\s*)?(?:\*\*)?([^:*]{1,40}?)(?:\*\*)?:\s+(.+)$/.exec(line);
    const start = m?.[1] ? toSeconds(m[1]) : segs.length ? segs[segs.length - 1].end : 0;
    if (m) segs.push({ speaker: m[2].trim(), start, end: start, text: m[3] });
    else segs.push({ speaker: 'Speaker', start, end: start, text: line });
  }
  return segs;
}

function toSeconds(t: string): number {
  return t.split(':').map(Number).reduce((acc, n) => acc * 60 + n, 0);
}

function splitTranscriptSection(body: string): { body: string; transcript: string | null } {
  const m = /\n?#{1,3}\s+Transcript\s*\n([\s\S]*)$/i.exec(body);
  if (!m) return { body, transcript: null };
  return { body: body.slice(0, m.index), transcript: m[1].trim() };
}

// ───────────────────────────── import ─────────────────────────────

function fromFile(f: File): InputFile {
  return {
    name: f.name,
    path: (f as File & { webkitRelativePath?: string }).webkitRelativePath || f.name,
    lastModified: f.lastModified,
    text: () => f.text(),
    blob: async () => f,
  };
}

function zipEntries(zip: JSZip): InputFile[] {
  const out: InputFile[] = [];
  zip.forEach((path, entry) => {
    if (entry.dir || path.startsWith('__MACOSX/') || /(^|\/)\.DS_Store$/.test(path)) return;
    out.push({
      name: path.split('/').pop() ?? path,
      path,
      lastModified: entry.date?.getTime(),
      text: () => entry.async('string'),
      blob: async () => {
        const b = await entry.async('blob');
        return new Blob([b], { type: guessMime(path) });
      },
    });
  });
  return out;
}

const isNoteFile = (n: string) => /\.(md|markdown|txt)$/i.test(n);

/** Import a mix of .md/.txt files and .zip archives (including Mem exports). */
export async function importFiles(
  repo: DexieNotesRepository,
  files: (File | InputFile)[],
  onProgress?: (done: number, total: number) => void,
): Promise<ImportResult> {
  const result: ImportResult = { noteIds: [], collectionIds: [], attachmentCount: 0, skipped: [], report: null };
  const plain: InputFile[] = [];
  for (const f of files) {
    const input = f instanceof Blob ? fromFile(f as File) : (f as InputFile);
    if (/\.zip$/i.test(input.name)) {
      const zip = await JSZip.loadAsync(await input.blob());
      const entries = zipEntries(zip);
      const root = findMemRoot(entries);
      if (root !== null) merge(result, await importMemExport(repo, entries, root, onProgress));
      else plain.push(...entries.filter((e) => isNoteFile(e.name)));
    } else if (isNoteFile(input.name)) {
      plain.push(input);
    } else {
      result.skipped.push(input.name);
    }
  }
  if (plain.length) merge(result, await importPlainFiles(repo, plain, onProgress));
  return result;
}

function merge(into: ImportResult, from: ImportResult) {
  into.noteIds.push(...from.noteIds);
  into.collectionIds.push(...from.collectionIds);
  into.attachmentCount += from.attachmentCount;
  into.skipped.push(...from.skipped);
  into.report = from.report ?? into.report;
}

async function importPlainFiles(
  repo: DexieNotesRepository,
  files: InputFile[],
  onProgress?: (done: number, total: number) => void,
): Promise<ImportResult> {
  const batch = files.slice(0, IMPORT_BATCH_LIMIT);
  const skipped = files.slice(IMPORT_BATCH_LIMIT).map((f) => f.path ?? f.name);
  const noteIds: string[] = [];
  const collectionIds = new Set<string>();
  let done = 0;
  for (const f of batch) {
    const raw = await f.text();
    const { meta, body } = parseFrontMatter(raw);
    const isTxt = /\.txt$/i.test(f.name);
    const { title, body: rest } = isTxt && !meta.title ? { title: baseName(f.name), body } : extractTitle(meta, body, f.name);
    const cols = await collectionsByName(repo, metaList(meta, 'collections', 'tags'));
    cols.forEach((c) => collectionIds.add(c));
    const content = isTxt ? plainTextDoc(rest) : fromMarkdown(rest);
    const created = toIso(metaString(meta, 'created', 'created_at', 'date', 'createdat'));
    const updated = toIso(metaString(meta, 'updated', 'updated_at', 'modified', 'updatedat', 'last_modified'));
    const fallback = f.lastModified ? new Date(f.lastModified).toISOString() : undefined;
    const note = await repo.createNote({
      title,
      content_json: content,
      source: 'import',
      source_meta: { file: f.path ?? f.name },
      created_at: created ?? updated ?? fallback,
      updated_at: updated ?? created ?? fallback,
      collectionIds: cols,
      versionReason: 'import',
    });
    noteIds.push(note.id);
    onProgress?.(++done, batch.length);
  }
  return { noteIds, collectionIds: [...collectionIds], attachmentCount: 0, skipped, report: null };
}

function plainTextDoc(text: string): JSONContent {
  const paras = text.replace(/\r\n?/g, '\n').split(/\n{2,}/);
  return {
    type: 'doc',
    content: paras.map((p) => ({
      type: 'paragraph',
      content: p.trim()
        ? p.split('\n').flatMap((line, i) => (i ? [{ type: 'hardBreak' }, ...(line ? [{ type: 'text', text: line }] : [])] : line ? [{ type: 'text', text: line }] : []))
        : [],
    })),
  };
}

async function collectionsByName(repo: DexieNotesRepository, names: string[]): Promise<string[]> {
  const ids: string[] = [];
  for (const name of names) {
    const existing = await repo.findCollectionByName(name);
    ids.push((existing ?? (await repo.createCollection(name))).id);
  }
  return ids;
}

/** Returns the folder prefix that holds `notes/` (e.g. "" or "mem-export/"), or null if not a Mem export. */
export function findMemRoot(entries: InputFile[]): string | null {
  for (const e of entries) {
    const m = /^(?:([^/]+\/))?notes\/.+\.(md|markdown)$/i.exec(e.path ?? '');
    if (m) return m[1] ?? '';
  }
  return null;
}

async function importMemExport(
  repo: DexieNotesRepository,
  all: InputFile[],
  root: string,
  onProgress?: (done: number, total: number) => void,
): Promise<ImportResult> {
  const rel = (e: InputFile) => (e.path ?? e.name).slice(root.length);
  const entries = all.filter((e) => (e.path ?? '').startsWith(root));
  const byPath = new Map(entries.map((e) => [rel(e), e]));
  const noteFiles = entries.filter((e) => rel(e).startsWith('notes/') && isNoteFile(e.name));
  const collectionFiles = entries.filter((e) => rel(e).startsWith('collections/') && isNoteFile(e.name));
  const reportFile = entries.find((e) => /(^|\/)export-report\.md$/i.test(rel(e)));
  const skipped = noteFiles.slice(IMPORT_BATCH_LIMIT * 50).map(rel); // a whole export is one batch

  // Transcript files ("X transcript.md") attach to the note "X" instead of becoming notes.
  const transcriptFor = new Map<string, InputFile>();
  const notes: InputFile[] = [];
  const keyOfName = (n: string) => n.toLowerCase().replace(/[\s_-]+/g, ' ').trim();
  const allNoteKeys = new Set(noteFiles.map((f) => keyOfName(baseName(rel(f)))));
  for (const f of noteFiles) {
    const m = /^(.*?)[\s_-]*(?:\(|-\s*)?transcript\)?$/i.exec(baseName(rel(f)));
    if (m && m[1] && allNoteKeys.has(keyOfName(m[1]))) transcriptFor.set(keyOfName(m[1]), f);
    else notes.push(f);
  }

  // Pre-assign ids so links between notes resolve in one pass (and keep original dates).
  const idByPath = new Map<string, string>();
  const idByName = new Map<string, string>();
  const parsed = new Map<string, { meta: FrontMatter; title: string; body: string }>();
  for (const f of notes) {
    const id = uuid();
    const raw = await f.text();
    const { meta, body } = parseFrontMatter(raw);
    const t = extractTitle(meta, body, f.name);
    idByPath.set(rel(f), id);
    idByName.set(keyOfName(baseName(rel(f))), id);
    idByName.set(keyOfName(t.title), id);
    parsed.set(rel(f), { meta, title: t.title, body: t.body });
  }

  const findNote = (fromPath: string, target: string): string | undefined => {
    const p = resolveLink(fromPath, target);
    if (!p) return undefined;
    return idByPath.get(p) ?? (isNoteFile(p) ? idByName.get(keyOfName(baseName(p))) : undefined);
  };

  const result: ImportResult = { noteIds: [], collectionIds: [], attachmentCount: 0, skipped, report: null };
  const titleById = new Map<string, string>();
  for (const [path, p] of parsed) titleById.set(idByPath.get(path)!, p.title);

  let done = 0;
  for (const f of notes) {
    const path = rel(f);
    const id = idByPath.get(path)!;
    const p = parsed.get(path)!;
    const split = splitTranscriptSection(p.body);
    let body = split.body;
    const pendingAttachments: { placeholder: string; file: InputFile; isImage: boolean; label: string }[] = [];

    body = body.replace(LINK_RE, (whole, bang: string, text: string, target: string) => {
      const url = target.replace(/\s+"[^"]*"$/, '');
      const resolved = resolveLink(path, url);
      if (resolved && resolved.startsWith('attachments/') && byPath.has(resolved)) {
        const placeholder = `kept-att-${pendingAttachments.length}-${uuid()}`;
        const file = byPath.get(resolved)!;
        const isImage = !!bang || guessMime(file.name).startsWith('image/');
        pendingAttachments.push({ placeholder, file, isImage, label: text || file.name });
        return isImage ? `![${text}](${placeholder})` : `[📎 ${file.name}](${placeholder})`;
      }
      const noteId = findNote(path, url);
      if (noteId && !bang) return `[${titleById.get(noteId) ?? text}](kept:note/${noteId})`;
      return whole;
    });
    body = body.replace(WIKI_RE, (whole, target: string) => {
      const noteId = idByName.get(keyOfName(target));
      return noteId ? `[${titleById.get(noteId) ?? target}](kept:note/${noteId})` : whole;
    });

    // Upload attachments now (they need the note id) and point the note at them.
    const created = toIso(metaString(p.meta, 'created', 'created_at', 'date', 'createdat'));
    const updated = toIso(metaString(p.meta, 'updated', 'updated_at', 'modified', 'updatedat', 'last_modified'));
    const audioIds: string[] = [];
    for (const a of pendingAttachments) {
      const blob = await a.file.blob();
      const att = await repo.addAttachment(id, blob, a.file.name, kindFromMime(blob.type || guessMime(a.file.name)));
      result.attachmentCount++;
      if (att.kind === 'audio') audioIds.push(att.id);
      body = body.split(a.placeholder).join(a.isImage ? `attachment:${att.id}` : `kept:attachment/${att.id}`);
    }

    const cols = await collectionsByName(repo, metaList(p.meta, 'collections', 'tags'));
    await repo.createNote({
      id,
      title: p.title,
      content_json: fromMarkdown(body),
      source: 'import',
      source_meta: { file: path, from: 'mem-export' },
      created_at: created ?? updated ?? undefined,
      updated_at: updated ?? created ?? undefined,
      collectionIds: cols,
      versionReason: 'import',
    });
    result.noteIds.push(id);
    cols.forEach((c) => result.collectionIds.push(c));

    // Transcripts: inline "## Transcript" section, or a sibling "<title> transcript.md".
    const sibling = transcriptFor.get(keyOfName(baseName(path)));
    const transcriptText = split.transcript ?? (sibling ? parseFrontMatter(await sibling.text()).body : null);
    if (transcriptText || audioIds.length) {
      const audio = audioIds.length ? await repo.getAttachment(audioIds[0]) : undefined;
      await repo.addVoiceRecording(id, {
        transcript: transcriptText ? parseTranscript(transcriptText) : [],
        storage_path: audio ? `attachment:${audio.id}` : null,
      });
    }
    onProgress?.(++done, notes.length);
  }

  // Collections: each index links to its notes.
  for (const f of collectionFiles) {
    const path = rel(f);
    const { meta, body } = parseFrontMatter(await f.text());
    const { title, body: rest } = extractTitle(meta, body, f.name);
    const description = metaString(meta, 'description') ?? '';
    const existing = await repo.findCollectionByName(title);
    const col = existing ?? (await repo.createCollection(title, description));
    if (existing && description && !existing.description) await repo.updateCollection(existing.id, { description });
    const members = new Set<string>();
    for (const m of rest.matchAll(LINK_RE)) {
      const id = findNote(path, m[3].replace(/\s+"[^"]*"$/, ''));
      if (id) members.add(id);
    }
    for (const m of rest.matchAll(WIKI_RE)) {
      const id = idByName.get(keyOfName(m[1]));
      if (id) members.add(id);
    }
    await repo.addToCollection([...members], col.id);
    result.collectionIds.push(col.id);
  }
  result.collectionIds = [...new Set(result.collectionIds)];

  if (reportFile) result.report = await reportFile.text();
  return result;
}

// ───────────────────────────── export ─────────────────────────────

export function slugify(title: string): string {
  const s = title
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^\w\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 80);
  return s || 'untitled';
}

function uniqueSlug(base: string, used: Set<string>): string {
  let s = base;
  let i = 2;
  while (used.has(s.toLowerCase())) s = `${base}-${i++}`;
  used.add(s.toLowerCase());
  return s;
}

function yamlValue(v: string): string {
  return /[:#\-\[\]{}"',&*!|>%@`]|^\s|\s$/.test(v) ? JSON.stringify(v) : v;
}

/** Whole library → ZIP: notes/, collections/, attachments/ (same layout as a Mem export). */
export async function exportLibrary(repo: DexieNotesRepository): Promise<Blob> {
  const zip = new JSZip();
  const notes = await repo.listNotes({ sort: 'created' });
  const collections = await repo.listCollections('title');
  const usedNotes = new Set<string>();
  const slugById = new Map<string, string>();
  for (const n of [...notes].reverse()) slugById.set(n.id, uniqueSlug(slugify(n.title || 'Untitled'), usedNotes));

  const attFile = new Map<string, string>();
  const atts = await repo.db.attachments.toArray();
  const live = new Set(notes.map((n) => n.id));
  for (const a of atts) {
    if (!live.has(a.note_id)) continue;
    const blob = await repo.getAttachmentBlob(a.id);
    if (!blob) continue;
    const file = `${a.id.slice(0, 8)}-${a.name.replace(/[/\\]/g, '_')}`;
    attFile.set(a.id, file);
    zip.file(`attachments/${file}`, blob);
  }

  for (const n of notes) {
    const doc = structuredClone(n.content_json);
    walk(doc, (node) => {
      if (node.type === 'image' && typeof node.attrs?.src === 'string' && node.attrs.src.startsWith('attachment:')) {
        const f = attFile.get(node.attrs.src.slice('attachment:'.length));
        if (f) node.attrs = { ...node.attrs, src: `../attachments/${encodeURI(f)}` };
      }
    });
    let md = toMarkdown(doc);
    md = md.replace(/\(kept:note\/([\w-]+)\)/g, (whole, id: string) => {
      const s = slugById.get(id);
      return s ? `(${encodeURI(s)}.md)` : whole;
    });
    md = md.replace(/\(kept:attachment\/([\w-]+)\)/g, (whole, id: string) => {
      const f = attFile.get(id);
      return f ? `(../attachments/${encodeURI(f)})` : whole;
    });
    md = md.replace(/\[#([^\]]+)\]\(kept:collection\/[\w-]+\)/g, '#$1');
    const cols = await repo.collectionsForNote(n.id);
    const fm = [
      '---',
      `title: ${yamlValue(n.title || 'Untitled')}`,
      `created: ${n.created_at}`,
      `updated: ${n.updated_at}`,
      ...(cols.length ? ['collections:', ...cols.map((c) => `  - ${yamlValue(c.name)}`)] : []),
      `source: ${n.source}`,
      '---',
      '',
    ].join('\n');
    const recs = await repo.listVoiceRecordings(n.id);
    const transcript = recs
      .flatMap((r) => r.transcript_json.segments)
      .map((s) => `**${s.speaker}:** ${s.text}`)
      .join('\n\n');
    zip.file(`notes/${slugById.get(n.id)}.md`, `${fm}# ${n.title || 'Untitled'}\n\n${md}${transcript ? `\n## Transcript\n\n${transcript}\n` : ''}`);
  }

  const usedCols = new Set<string>();
  for (const c of collections) {
    const members = await repo.listNotes({ collectionId: c.id, sort: 'title' });
    const lines = members.map((m) => `- [${(m.title || 'Untitled').replace(/[[\]]/g, '')}](../notes/${encodeURI(slugById.get(m.id) ?? '')}.md)`);
    const fm = ['---', `title: ${yamlValue(c.name)}`, ...(c.description ? [`description: ${yamlValue(c.description)}`] : []), `created: ${c.created_at}`, '---', ''].join('\n');
    zip.file(`collections/${uniqueSlug(slugify(c.name), usedCols)}.md`, `${fm}# ${c.name}\n\n${c.description ? c.description + '\n\n' : ''}${lines.join('\n')}\n`);
  }
  return zip.generateAsync({ type: 'blob', mimeType: 'application/zip' });
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}

/** Used by tests and the export: collection tags/mentions present in a document. */
export function referencedIds(doc: JSONContent): { notes: string[]; collections: string[]; files: string[] } {
  const notes: string[] = [];
  const collections: string[] = [];
  const files: string[] = [];
  walk(doc, (n) => {
    if (n.type === NOTE_MENTION) notes.push(String(n.attrs?.id));
    if (n.type === COLLECTION_TAG) collections.push(String(n.attrs?.id));
    if (n.type === FILE_ATTACHMENT) files.push(String(n.attrs?.attachmentId));
  });
  return { notes, collections, files };
}
