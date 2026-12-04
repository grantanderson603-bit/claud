/**
 * Helpers that read and convert note documents (Tiptap JSON) without an editor:
 * plain text, mentions, tags, Markdown in and out.
 */
import type { JSONContent } from '@tiptap/core';
import { MarkdownManager } from '@tiptap/markdown';
import { baseExtensions, COLLECTION_TAG, FILE_ATTACHMENT, NOTE_MENTION } from './editor/extensions';

let manager: MarkdownManager | null = null;
function md(): MarkdownManager {
  if (!manager) manager = new MarkdownManager({ extensions: baseExtensions() });
  return manager;
}

export const EMPTY_DOC: JSONContent = { type: 'doc', content: [{ type: 'paragraph' }] };

export function walk(node: JSONContent | undefined, visit: (n: JSONContent) => void): void {
  if (!node) return;
  visit(node);
  node.content?.forEach((c) => walk(c, visit));
}

const BLOCKS = new Set([
  'paragraph', 'heading', 'blockquote', 'codeBlock', 'listItem', 'taskItem', 'tableRow', 'horizontalRule', FILE_ATTACHMENT, 'image',
]);

/** Plain text of a document, one line per block. */
export function docText(doc: JSONContent | undefined): string {
  const out: string[] = [];
  let line = '';
  const flush = () => {
    if (line.trim()) out.push(line.trim());
    line = '';
  };
  const visit = (n: JSONContent) => {
    if (n.type === 'text') line += n.text ?? '';
    else if (n.type === NOTE_MENTION) line += `@${n.attrs?.label ?? ''}`;
    else if (n.type === COLLECTION_TAG) line += `#${n.attrs?.label ?? ''}`;
    else if (n.type === 'hardBreak') line += ' ';
    else if (n.type === FILE_ATTACHMENT) line += `📎 ${n.attrs?.name ?? ''}`;
    else if (n.type === 'tableCell' || n.type === 'tableHeader') line += ' ';
    n.content?.forEach(visit);
    if (n.type && BLOCKS.has(n.type)) flush();
  };
  visit(doc ?? EMPTY_DOC);
  flush();
  return out.join('\n');
}

export function isDocEmpty(doc: JSONContent | undefined): boolean {
  if (!doc) return true;
  let content = false;
  walk(doc, (n) => {
    if (n.type && n.type !== 'doc' && n.type !== 'paragraph' && n.type !== 'text') content = true;
    if (n.type === 'text' && (n.text ?? '').trim()) content = true;
  });
  return !content;
}

export function mentionedNoteIds(doc: JSONContent | undefined): string[] {
  const ids = new Set<string>();
  walk(doc, (n) => {
    if (n.type === NOTE_MENTION && typeof n.attrs?.id === 'string' && n.attrs.id) ids.add(n.attrs.id);
  });
  return [...ids];
}

export function taggedCollectionIds(doc: JSONContent | undefined): string[] {
  const ids = new Set<string>();
  walk(doc, (n) => {
    if (n.type === COLLECTION_TAG && typeof n.attrs?.id === 'string' && n.attrs.id) ids.add(n.attrs.id);
  });
  return [...ids];
}

export function attachmentIds(doc: JSONContent | undefined): string[] {
  const ids = new Set<string>();
  walk(doc, (n) => {
    if (n.type === FILE_ATTACHMENT && typeof n.attrs?.attachmentId === 'string') ids.add(n.attrs.attachmentId);
    if (n.type === 'image' && typeof n.attrs?.src === 'string' && n.attrs.src.startsWith('attachment:')) {
      ids.add(n.attrs.src.slice('attachment:'.length));
    }
  });
  return [...ids];
}

/** Replace every collection tag / mention label for an id (after a rename). */
export function relabel(doc: JSONContent, type: string, id: string, label: string): JSONContent {
  const copy = structuredClone(doc);
  walk(copy, (n) => {
    if (n.type === type && n.attrs?.id === id) n.attrs = { ...n.attrs, label };
  });
  return copy;
}

/** Tiptap JSON → Markdown. Mentions/tags/files become `kept:` links (see `fromMarkdown`). */
export function toMarkdown(doc: JSONContent | undefined): string {
  if (!doc) return '';
  try {
    return md().serialize(doc).replace(/\n{3,}/g, '\n\n').trim() + '\n';
  } catch {
    return docText(doc) + '\n';
  }
}

/**
 * Markdown → Tiptap JSON. `kept:note/<id>`, `kept:collection/<id>` and
 * `kept:attachment/<id>` links turn back into mention, tag and file nodes.
 */
export function fromMarkdown(markdown: string): JSONContent {
  const text = markdown.replace(/\r\n?/g, '\n');
  if (!text.trim()) return structuredClone(EMPTY_DOC);
  let doc: JSONContent;
  try {
    doc = md().parse(text);
  } catch {
    doc = {
      type: 'doc',
      content: text.split(/\n{2,}/).map((p) => ({ type: 'paragraph', content: p ? [{ type: 'text', text: p }] : [] })),
    };
  }
  return reviveKeptLinks(doc);
}

function reviveKeptLinks(doc: JSONContent): JSONContent {
  const fix = (node: JSONContent): JSONContent => {
    if (!node.content) return node;
    const content: JSONContent[] = [];
    for (const child of node.content) {
      const link = child.type === 'text' ? child.marks?.find((m) => m.type === 'link') : undefined;
      const href = typeof link?.attrs?.href === 'string' ? link.attrs.href : '';
      const m = /^kept:(note|collection|attachment)\/(.*)$/.exec(href);
      if (child.type === 'text' && m) {
        const label = (child.text ?? '').replace(/^[@#]/, '').replace(/^📎\s*/, '');
        if (m[1] === 'note') content.push({ type: NOTE_MENTION, attrs: { id: m[2], label } });
        else if (m[1] === 'collection') content.push({ type: COLLECTION_TAG, attrs: { id: m[2], label } });
        else content.push({ type: 'text', text: `📎 ${label}`, marks: [{ type: 'link', attrs: { href } }] });
        continue;
      }
      content.push(fix(child));
    }
    // A paragraph holding only a kept:attachment link becomes a file chip.
    const next = { ...node, content };
    return next;
  };
  const fixed = fix(doc);
  // Promote paragraphs that only contain an attachment link to file chips.
  fixed.content = (fixed.content ?? []).map((block) => {
    if (block.type !== 'paragraph' || block.content?.length !== 1) return block;
    const only = block.content[0];
    const href = only.marks?.find((m) => m.type === 'link')?.attrs?.href;
    if (typeof href === 'string' && href.startsWith('kept:attachment/')) {
      return {
        type: FILE_ATTACHMENT,
        attrs: { attachmentId: href.slice('kept:attachment/'.length), name: (only.text ?? '').replace(/^📎\s*/, ''), mime: '', bytes: 0 },
      };
    }
    return block;
  });
  return fixed;
}

/** Derive a title from a document's first line (used when a note has no title). */
export function firstLine(doc: JSONContent | undefined, max = 80): string {
  const line = docText(doc).split('\n')[0] ?? '';
  return line.length > max ? line.slice(0, max - 1) + '…' : line;
}

export function excerpt(text: string, max = 140): string {
  const flat = text.replace(/\s+/g, ' ').trim();
  return flat.length > max ? flat.slice(0, max - 1) + '…' : flat;
}
