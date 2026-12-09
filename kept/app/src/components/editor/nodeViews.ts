'use client';
/**
 * Editor node views for attachments:
 *  - Images: show the picture with an "understood" status badge; hover →
 *    "Insert text" (OCR) above or below. Externally linked images can't be indexed.
 *  - Files: a chip. PDFs open as an inline embed (collapsible to the chip) with a
 *    status badge and a button for the full-screen lightbox.
 */
import Image from '@tiptap/extension-image';
import { liveQuery } from 'dexie';
import type { Editor } from '@tiptap/core';
import { FileAttachment } from '@/lib/editor/extensions';
import { runtime } from '@/lib/runtime';
import { openDialog, toast } from '@/state/ui';
import { fromMarkdown } from '@/lib/content';
import type { Attachment } from '@/lib/types';
import { LIMITS } from '@/lib/ai/config';

const objectUrls = new Map<string, string>();

export async function attachmentUrl(id: string): Promise<string | null> {
  const cached = objectUrls.get(id);
  if (cached) return cached;
  const { repo, sync } = runtime();
  const blob = (await repo.getAttachmentBlob(id)) ?? (await sync.ensureBlob(id).catch(() => undefined));
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  objectUrls.set(id, url);
  return url;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function statusInfo(a: Attachment | undefined, external: boolean): { cls: string; label: string; tip: string } {
  if (external) return { cls: 'external', label: 'Not indexed', tip: 'This image is linked from another website, so Kept can’t index it. Download it and add it again to make it searchable.' };
  if (!a) return { cls: 'processing', label: '…', tip: 'Loading' };
  if (a.status === 'understood') {
    const pages = a.page_count ?? 0;
    const limit = pages > LIMITS.pdfDetailedPages ? ` The first ${LIMITS.pdfDetailedPages} pages are indexed in detail; the rest as a summary.` : '';
    return { cls: 'understood', label: 'Understood', tip: `Understood — searchable and available in Chat.${limit}` };
  }
  if (a.status === 'error') return { cls: 'error', label: 'Couldn’t read', tip: a.error ?? 'Kept couldn’t read this file.' };
  if (a.status === 'processing') {
    const ai = runtime().ai;
    return ai.available
      ? { cls: 'processing', label: 'Reading…', tip: 'Kept is reading this file so it can be searched and used in Chat.' }
      : { cls: 'paused', label: 'Not indexed', tip: ai.message ?? 'AI isn’t set up, so this file isn’t indexed yet.' };
  }
  return { cls: 'external', label: '', tip: '' };
}

function watchAttachment(id: string, fn: (a: Attachment | undefined) => void): () => void {
  const sub = liveQuery(() => runtime().repo.getAttachment(id)).subscribe({ next: fn, error: () => fn(undefined) });
  return () => sub.unsubscribe();
}

/** The text part of an image's extracted text (before the "---" description). */
export function imageText(extracted: string | null): string {
  if (!extracted) return '';
  const text = extracted.split(/^---\s*$/m)[0].trim();
  return text === '(no text)' ? '' : text;
}

function insertTextAround(editor: Editor, getPos: () => number | undefined, src: string, where: 'above' | 'below', text: string) {
  // Find the image by its src (positions can shift if the note changed since this view was drawn).
  let pos: number | undefined;
  let size = 1;
  editor.state.doc.descendants((n, p) => {
    if (pos !== undefined) return false;
    if (n.type.name === 'image' && n.attrs.src === src) {
      pos = p;
      size = n.nodeSize;
    }
    return true;
  });
  pos ??= getPos();
  if (pos === undefined) return;
  const doc = fromMarkdown(text);
  editor
    .chain()
    .focus()
    .insertContentAt(where === 'above' ? pos : pos + size, doc.content ?? [])
    .run();
}

export const KeptImage = Image.extend({
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const dom = el('figure', 'kept-image');
      const img = el('img');
      img.alt = node.attrs.alt ?? '';
      dom.appendChild(img);
      const badge = el('span', 'ai-badge');
      dom.appendChild(badge);
      const src = String(node.attrs.src ?? '');
      const attId = src.startsWith('attachment:') ? src.slice('attachment:'.length) : null;
      let current: Attachment | undefined;

      const tools = el('div', 'img-tools');
      const insertBtn = el('button', 'img-tool', 'Insert text');
      insertBtn.type = 'button';
      insertBtn.setAttribute('data-testid', 'insert-text');
      const menu = el('div', 'img-menu');
      const above = el('button', 'img-tool', 'Insert above');
      const below = el('button', 'img-tool', 'Insert below');
      above.type = below.type = 'button';
      menu.append(above, below);
      menu.hidden = true;
      tools.append(insertBtn, menu);
      if (editor.isEditable && attId) dom.appendChild(tools);
      insertBtn.addEventListener('mousedown', (e) => e.preventDefault());
      insertBtn.addEventListener('click', () => {
        if (!current || current.status !== 'understood') {
          toast(current?.status === 'error' ? current.error ?? 'Kept couldn’t read this image.' : 'Kept is still reading this image — try again in a moment.');
          return;
        }
        if (!imageText(current.extracted_text)) {
          toast('No text found in this image.');
          return;
        }
        menu.hidden = !menu.hidden;
      });
      for (const [b, where] of [
        [above, 'above'],
        [below, 'below'],
      ] as const) {
        b.addEventListener('mousedown', (e) => e.preventDefault());
        b.addEventListener('click', () => {
          menu.hidden = true;
          insertTextAround(editor, getPos as () => number | undefined, src, where, imageText(current?.extracted_text ?? null));
        });
      }

      const render = () => {
        const info = statusInfo(current, !attId);
        badge.className = `ai-badge ${info.cls}`;
        badge.textContent = info.label;
        badge.title = info.tip;
        badge.hidden = !info.label;
        dom.setAttribute('data-status', info.cls);
      };
      let stop: (() => void) | null = null;
      if (attId) {
        dom.classList.add('loading');
        void attachmentUrl(attId).then((url) => {
          dom.classList.remove('loading');
          if (url) img.src = url;
          else dom.classList.add('missing');
        });
        stop = watchAttachment(attId, (a) => {
          current = a;
          render();
        });
      } else {
        img.src = src;
      }
      render();
      img.addEventListener('dblclick', () => attId && openDialog({ kind: 'lightbox', attachmentId: attId }));
      return {
        dom,
        destroy: () => stop?.(),
        stopEvent: (e) => tools.contains(e.target as Node),
        ignoreMutation: () => true,
      };
    };
  },
}).configure({ allowBase64: true });

function formatBytes(n: number): string {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

export const FileChip = FileAttachment.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      collapsed: { default: false, parseHTML: (e) => e.getAttribute('data-collapsed') === 'true', renderHTML: (a) => ({ 'data-collapsed': String(!!a.collapsed) }) },
    };
  },
  addNodeView() {
    return ({ node, editor, getPos }) => {
      const id = String(node.attrs.attachmentId ?? '');
      const name = String(node.attrs.name ?? 'file');
      const isPdf = String(node.attrs.mime ?? '').includes('pdf') || /\.pdf$/i.test(name);
      const dom = el('div', isPdf && !node.attrs.collapsed ? 'file-embed' : 'file-chip');
      dom.contentEditable = 'false';
      dom.setAttribute('data-type', 'fileAttachment');
      const head = el('div', 'file-head');
      head.append(el('span', 'file-chip-icon', isPdf ? '📄' : '📎'), el('span', 'file-chip-name', name), el('span', 'file-chip-size', formatBytes(Number(node.attrs.bytes ?? 0))));
      const badge = el('span', 'ai-badge');
      head.appendChild(badge);
      dom.appendChild(head);
      let current: Attachment | undefined;
      const render = () => {
        const info = statusInfo(current, false);
        badge.className = `ai-badge ${info.cls}`;
        badge.textContent = isPdf ? info.label + (current?.page_count ? ` · ${current.page_count} pages` : '') : '';
        badge.title = info.tip;
        badge.hidden = !isPdf || !info.label;
      };
      const stop = id ? watchAttachment(id, (a) => ((current = a), render())) : null;

      const download = async () => {
        const url = await attachmentUrl(id);
        if (!url) return toast('This file is not available on this device yet.');
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
      };

      if (isPdf) {
        const actions = el('span', 'file-actions');
        const openBtn = el('button', 'btn small', 'Open');
        const toggle = el('button', 'btn small', node.attrs.collapsed ? 'Expand' : 'Collapse');
        openBtn.type = toggle.type = 'button';
        openBtn.addEventListener('click', () => openDialog({ kind: 'lightbox', attachmentId: id }));
        toggle.addEventListener('click', () => {
          const pos = (getPos as () => number | undefined)();
          if (pos === undefined) return;
          editor.view.dispatch(editor.state.tr.setNodeMarkup(pos, undefined, { ...node.attrs, collapsed: !node.attrs.collapsed }));
        });
        actions.append(openBtn, toggle);
        head.appendChild(actions);
        if (!node.attrs.collapsed) {
          const frame = el('iframe', 'pdf-frame');
          frame.title = name;
          void attachmentUrl(id).then((url) => {
            if (url) frame.src = `${url}#view=FitH`;
            else frame.replaceWith(el('p', 'muted small pad', 'This PDF is not available on this device yet.'));
          });
          dom.appendChild(frame);
        }
      } else {
        dom.title = 'Download';
        dom.addEventListener('click', () => void download());
      }
      render();
      return { dom, destroy: () => stop?.(), stopEvent: (e) => e.type !== 'dragstart' && dom.contains(e.target as Node) && e.target !== dom, ignoreMutation: () => true };
    };
  },
});
