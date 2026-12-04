'use client';
import { useEffect, useMemo, useRef } from 'react';
import { EditorContent, useEditor, type Editor } from '@tiptap/react';
import { BubbleMenu } from '@tiptap/react/menus';
import { Extension, type AnyExtension, type JSONContent, type Range } from '@tiptap/core';
import Image from '@tiptap/extension-image';
import Suggestion from '@tiptap/suggestion';
import { Placeholder } from '@tiptap/extensions';
import { baseExtensions, FileAttachment, FILE_ATTACHMENT, slashPluginKey } from '@/lib/editor/extensions';
import { runtime } from '@/lib/runtime';
import { resolveTemplate } from '@/lib/actions';
import { prompt, toast } from '@/state/ui';
import { FindInNote } from './find';
import { suggestionRenderer, type SuggestItem } from './suggest';
import { IconClearFormat, IconLink } from '../Icons';

const MAX_BYTES = 25 * 1024 * 1024;

// ───────────────────── attachments (images + file chips) ─────────────────────

const objectUrls = new Map<string, string>();

async function attachmentUrl(id: string): Promise<string | null> {
  const cached = objectUrls.get(id);
  if (cached) return cached;
  const { repo, sync } = runtime();
  const blob = (await repo.getAttachmentBlob(id)) ?? (await sync.ensureBlob(id).catch(() => undefined));
  if (!blob) return null;
  const url = URL.createObjectURL(blob);
  objectUrls.set(id, url);
  return url;
}

const KeptImage = Image.extend({
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('figure');
      dom.className = 'kept-image';
      const img = document.createElement('img');
      img.alt = node.attrs.alt ?? '';
      dom.appendChild(img);
      const src = String(node.attrs.src ?? '');
      if (src.startsWith('attachment:')) {
        dom.classList.add('loading');
        void attachmentUrl(src.slice('attachment:'.length)).then((url) => {
          dom.classList.remove('loading');
          if (url) img.src = url;
          else dom.classList.add('missing');
        });
      } else {
        img.src = src;
      }
      return { dom };
    };
  },
}).configure({ allowBase64: true });

function formatBytes(n: number): string {
  if (!n) return '';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(0)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

const FileChip = FileAttachment.extend({
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('div');
      dom.className = 'file-chip';
      dom.contentEditable = 'false';
      dom.setAttribute('data-type', FILE_ATTACHMENT);
      const name = String(node.attrs.name ?? 'file');
      dom.innerHTML = `<span class="file-chip-icon">📎</span><span class="file-chip-name"></span><span class="file-chip-size"></span>`;
      dom.querySelector('.file-chip-name')!.textContent = name;
      dom.querySelector('.file-chip-size')!.textContent = formatBytes(Number(node.attrs.bytes ?? 0));
      dom.title = 'Download';
      dom.addEventListener('click', async () => {
        const id = String(node.attrs.attachmentId ?? '');
        const url = await attachmentUrl(id);
        if (!url) return toast('This file is not available on this device yet.');
        const a = document.createElement('a');
        a.href = url;
        a.download = name;
        a.click();
      });
      return { dom };
    };
  },
});

export async function insertFiles(editor: Editor, noteId: string | null, files: File[], pos?: number): Promise<void> {
  if (!noteId) {
    toast('Add images and files inside a note.');
    return;
  }
  const { repo } = runtime();
  for (const file of files) {
    if (file.size > MAX_BYTES) {
      toast(`${file.name} is larger than 25 MB.`, { tone: 'error' });
      continue;
    }
    const att = await repo.addAttachment(noteId, file, file.name || 'pasted-file');
    const node: JSONContent =
      att.kind === 'image'
        ? { type: 'image', attrs: { src: `attachment:${att.id}`, alt: att.name } }
        : { type: FILE_ATTACHMENT, attrs: { attachmentId: att.id, name: att.name, mime: att.mime, bytes: att.bytes } };
    const chain = editor.chain().focus();
    if (pos !== undefined) chain.insertContentAt(pos, node).run();
    else chain.insertContent(node).run();
  }
}

function pickFiles(accept: string): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = true;
    input.onchange = () => resolve([...(input.files ?? [])]);
    input.click();
  });
}

// ───────────────────────────── slash menu ─────────────────────────────

interface SlashItem {
  id: string;
  label: string;
  hint?: string;
  icon: string;
  group: string;
  keywords?: string;
  run: (editor: Editor, range: Range) => void | Promise<void>;
}

function slashCommands(noteId: string | null): SlashItem[] {
  const block = 'Basic blocks';
  return [
    { id: 'h1', label: 'Heading 1', hint: '#', icon: 'H1', group: block, run: (e, r) => void e.chain().focus().deleteRange(r).setNode('heading', { level: 1 }).run() },
    { id: 'h2', label: 'Heading 2', hint: '##', icon: 'H2', group: block, run: (e, r) => void e.chain().focus().deleteRange(r).setNode('heading', { level: 2 }).run() },
    { id: 'h3', label: 'Heading 3', hint: '###', icon: 'H3', group: block, run: (e, r) => void e.chain().focus().deleteRange(r).setNode('heading', { level: 3 }).run() },
    { id: 'bullet', label: 'Bulleted list', hint: '-', icon: '•', group: block, keywords: 'bullet ul', run: (e, r) => void e.chain().focus().deleteRange(r).toggleBulletList().run() },
    { id: 'numbered', label: 'Numbered list', hint: '1', icon: '1.', group: block, keywords: 'ordered ol', run: (e, r) => void e.chain().focus().deleteRange(r).toggleOrderedList().run() },
    { id: 'checklist', label: 'Checklist', hint: '[]', icon: '☑', group: block, keywords: 'todo task checkbox', run: (e, r) => void e.chain().focus().deleteRange(r).toggleTaskList().run() },
    { id: 'quote', label: 'Quote', hint: '>', icon: '❝', group: block, keywords: 'blockquote', run: (e, r) => void e.chain().focus().deleteRange(r).toggleBlockquote().run() },
    { id: 'code', label: 'Code block', hint: '```', icon: '</>', group: block, run: (e, r) => void e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
    { id: 'divider', label: 'Divider', hint: '---', icon: '—', group: block, keywords: 'hr rule line', run: (e, r) => void e.chain().focus().deleteRange(r).setHorizontalRule().run() },
    { id: 'table', label: 'Table', hint: '|', icon: '▦', group: block, run: (e, r) => void e.chain().focus().deleteRange(r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
    {
      id: 'image', label: 'Image', icon: '🖼', group: 'Media', keywords: 'picture photo',
      run: async (e, r) => {
        e.chain().focus().deleteRange(r).run();
        await insertFiles(e, noteId, await pickFiles('image/*'));
      },
    },
    {
      id: 'file', label: 'File', icon: '📎', group: 'Media', keywords: 'attachment pdf upload',
      run: async (e, r) => {
        e.chain().focus().deleteRange(r).run();
        await insertFiles(e, noteId, await pickFiles('*/*'));
      },
    },
  ];
}

function SlashMenu(noteId: string | null) {
  return Extension.create({
    name: 'keptSlash',
    addProseMirrorPlugins() {
      return [
        Suggestion<SlashItem>({
          editor: this.editor,
          char: '/',
          pluginKey: slashPluginKey,
          allowSpaces: true,
          items: async ({ query }) => {
            const q = query.toLowerCase().trim();
            const templates = await runtime().repo.listTemplates();
            const tItems: SlashItem[] = templates.map((t) => ({
              id: `tpl-${t.id}`,
              label: t.name,
              icon: '▤',
              group: 'Templates',
              keywords: 'template',
              run: async (e, r) => {
                e.chain().focus().deleteRange(r).run();
                const res = await resolveTemplate(t.id);
                if (!res) return;
                e.chain().focus().insertContent(res.content.content ?? []).run();
                if (noteId) for (const cid of res.collectionIds) await runtime().repo.addToCollection([noteId], cid);
              },
            }));
            const all = [...slashCommands(noteId), ...tItems];
            if (!q) return all;
            return all.filter((i) => `${i.label} ${i.keywords ?? ''}`.toLowerCase().includes(q));
          },
          command: ({ editor, range, props }) => void props.run(editor, range),
          render: suggestionRenderer<SlashItem>('/', (items, props) =>
            items.map<SuggestItem>((i) => ({
              id: i.id,
              label: i.label,
              hint: i.hint,
              icon: i.icon,
              group: i.group,
              run: () => props.command(i),
            })),
          ),
        }),
      ];
    },
  });
}

// ───────────────────────────── extra keys ─────────────────────────────

const KeptKeys = Extension.create({
  name: 'keptKeys',
  addKeyboardShortcuts() {
    return {
      'Mod-Shift-x': () => this.editor.commands.toggleStrike(),
      'Mod-k': () => {
        if (this.editor.state.selection.empty) return false;
        void promptLink(this.editor);
        return true;
      },
      // Cmd+E is "find previous" in Kept (handled globally), not inline code.
      'Mod-e': () => true,
    };
  },
});

async function promptLink(editor: Editor): Promise<void> {
  const prev = editor.getAttributes('link').href as string | undefined;
  const url = await prompt('Link', 'Paste or type a URL', { initial: prev ?? 'https://', confirm: 'Apply' });
  if (url === null) return;
  if (!url.trim() || url.trim() === 'https://') editor.chain().focus().extendMarkRange('link').unsetLink().run();
  else editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run();
}

// ───────────────────────────── component ─────────────────────────────

interface NoteItem {
  id: string;
  label: string;
  create?: boolean;
}

export interface KeptEditorProps {
  /** The note being edited (null in the template editor: no uploads, no collection side-effects). */
  noteId: string | null;
  initial: JSONContent;
  editable?: boolean;
  placeholder?: string;
  autofocus?: boolean;
  onChange?: (doc: JSONContent) => void;
  onBlur?: () => void;
  onReady?: (editor: Editor | null) => void;
  testId?: string;
}

export function KeptEditor({ noteId, initial, editable = true, placeholder, autofocus, onChange, onBlur, onReady, testId }: KeptEditorProps) {
  const onChangeRef = useRef(onChange);
  const onBlurRef = useRef(onBlur);
  useEffect(() => {
    onChangeRef.current = onChange;
    onBlurRef.current = onBlur;
  });

  const extensions = useMemo<AnyExtension[]>(() => {
    const base = baseExtensions({
      noteSuggestion: {
        items: async ({ query }) => {
          const notes = await runtime().repo.searchTitles(query, 6);
          const items: NoteItem[] = notes.filter((n) => n.id !== noteId).map((n) => ({ id: n.id, label: n.title || 'Untitled' }));
          const q = query.trim();
          if (q && !items.some((i) => i.label.toLowerCase() === q.toLowerCase())) items.push({ id: '__create', label: q, create: true });
          return items;
        },
        render: suggestionRenderer<NoteItem>('@', (items, props) =>
          items.map((i) => ({
            id: i.id,
            label: i.create ? `Create a new note “${i.label}”` : i.label,
            icon: i.create ? '+' : '↗',
            group: i.create ? undefined : 'Notes',
            run: async () => {
              if (i.create) {
                const n = await runtime().repo.createNote({ title: i.label });
                props.command({ id: n.id, label: n.title });
              } else {
                props.command({ id: i.id, label: i.label });
              }
            },
          })),
        ),
      },
      tagSuggestion: {
        items: async ({ query }) => {
          if (query.startsWith('#')) return []; // typing a heading (##)
          const q = query.trim().toLowerCase();
          const cols = await runtime().repo.listCollections('title');
          const items: NoteItem[] = cols.filter((c) => c.name.toLowerCase().includes(q)).slice(0, 6).map((c) => ({ id: c.id, label: c.name }));
          if (q && !cols.some((c) => c.name.toLowerCase() === q)) items.push({ id: '__create', label: query.trim(), create: true });
          return items;
        },
        render: suggestionRenderer<NoteItem>('#', (items, props) =>
          items.map((i) => ({
            id: i.id,
            label: i.create ? `Create collection “${i.label}”` : i.label,
            icon: i.create ? '+' : '#',
            group: i.create ? undefined : 'Collections',
            run: async () => {
              const { repo } = runtime();
              const col = i.create ? (await repo.findCollectionByName(i.label)) ?? (await repo.createCollection(i.label)) : await repo.getCollection(i.id);
              if (!col) return;
              props.command({ id: col.id, label: col.name });
              if (noteId) {
                await repo.addToCollection([noteId], col.id);
                toast(`Added to ${col.name}.`);
              }
            },
          })),
        ),
      },
    }).map((ext) => (ext.name === 'image' ? KeptImage : ext.name === FILE_ATTACHMENT ? FileChip : ext));
    return [
      ...base,
      Placeholder.configure({
        placeholder: ({ node }) =>
          node.type.name === 'heading' ? `Heading ${node.attrs.level}` : placeholder ?? 'Start writing, or type / for commands, @ to link a note, # to add to a collection',
        showOnlyCurrent: true,
      }),
      FindInNote,
      SlashMenu(noteId),
      KeptKeys,
    ];
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [noteId]);

  const editor = useEditor(
    {
      immediatelyRender: false,
      extensions,
      content: initial,
      editable,
      autofocus: autofocus ? 'end' : false,
      editorProps: {
        attributes: { class: 'prose-kept', spellcheck: 'true', ...(testId ? { 'data-testid': testId } : {}) },
        handlePaste: (_view, event) => {
          const files = [...(event.clipboardData?.files ?? [])];
          if (!files.length || !editorRef.current) return false;
          void insertFiles(editorRef.current, noteId, files);
          return true;
        },
        handleDrop: (view, event, _slice, moved) => {
          if (moved) return false;
          const files = [...(event.dataTransfer?.files ?? [])];
          if (!files.length || !editorRef.current) return false;
          event.preventDefault();
          const pos = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
          void insertFiles(editorRef.current, noteId, files, pos);
          return true;
        },
      },
      onUpdate: ({ editor: e }) => onChangeRef.current?.(e.getJSON()),
      onBlur: () => onBlurRef.current?.(),
    },
    [extensions],
  );
  const editorRef = useRef<Editor | null>(null);
  useEffect(() => {
    editorRef.current = editor;
    onReady?.(editor);
    return () => onReady?.(null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor]);

  useEffect(() => {
    if (editor && editor.isEditable !== editable) editor.setEditable(editable);
  }, [editor, editable]);

  return (
    <div className="editor-wrap">
      {editor && editable && (
        <BubbleMenu
          editor={editor}
          shouldShow={({ editor: e, state }) => !state.selection.empty && e.isEditable && !e.isActive('codeBlock') && !e.isActive('image')}
          className="format-bar"
        >
          <FormatButton editor={editor} label="Bold" active={editor.isActive('bold')} onClick={() => editor.chain().focus().toggleBold().run()}>
            <b>B</b>
          </FormatButton>
          <FormatButton editor={editor} label="Italic" active={editor.isActive('italic')} onClick={() => editor.chain().focus().toggleItalic().run()}>
            <i>I</i>
          </FormatButton>
          <FormatButton editor={editor} label="Strikethrough" active={editor.isActive('strike')} onClick={() => editor.chain().focus().toggleStrike().run()}>
            <s>S</s>
          </FormatButton>
          <span className="format-sep" />
          {[1, 2, 3].map((level) => (
            <FormatButton
              key={level}
              editor={editor}
              label={`Heading ${level}`}
              active={editor.isActive('heading', { level })}
              onClick={() => editor.chain().focus().toggleHeading({ level: level as 1 | 2 | 3 }).run()}
            >
              H{level}
            </FormatButton>
          ))}
          <span className="format-sep" />
          <FormatButton editor={editor} label="Link" active={editor.isActive('link')} onClick={() => void promptLink(editor)}>
            <IconLink size={15} />
          </FormatButton>
          <FormatButton editor={editor} label="Clear formatting" active={false} onClick={() => editor.chain().focus().unsetAllMarks().clearNodes().run()}>
            <IconClearFormat size={15} />
          </FormatButton>
        </BubbleMenu>
      )}
      <EditorContent editor={editor} className="editor-content" />
    </div>
  );
}

function FormatButton({
  label,
  active,
  onClick,
  children,
}: {
  editor: Editor;
  label: string;
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      className={`format-btn${active ? ' active' : ''}`}
      aria-label={label}
      title={label}
      onMouseDown={(e) => e.preventDefault()}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
