/**
 * The Kept editor schema. `baseExtensions()` is used everywhere a document is
 * parsed or rendered (editor, Markdown import/export, read-only previews), so
 * every place agrees on node names.
 */
import { Extension, InputRule, Node, mergeAttributes, type AnyExtension, type Editor } from '@tiptap/core';
import StarterKit from '@tiptap/starter-kit';
import Mention from '@tiptap/extension-mention';
import Image from '@tiptap/extension-image';
import { TaskList, TaskItem } from '@tiptap/extension-list';
import { TableKit } from '@tiptap/extension-table';
import HorizontalRule from '@tiptap/extension-horizontal-rule';
import { PluginKey } from '@tiptap/pm/state';
import type { SuggestionOptions } from '@tiptap/suggestion';

export const NOTE_MENTION = 'noteMention';
export const COLLECTION_TAG = 'collectionTag';
export const FILE_ATTACHMENT = 'fileAttachment';

export const notePluginKey = new PluginKey('noteMentionSuggest');
export const tagPluginKey = new PluginKey('collectionTagSuggest');
export const slashPluginKey = new PluginKey('slashSuggest');

type SuggestionConfig = Omit<SuggestionOptions, 'editor'>;

export interface EditorHooks {
  noteSuggestion?: Partial<SuggestionConfig>;
  tagSuggestion?: Partial<SuggestionConfig>;
}

export const NoteMention = Mention.extend({
  name: NOTE_MENTION,
  renderMarkdown: (node: { attrs?: Record<string, unknown> }) =>
    `[${String(node.attrs?.label ?? '')}](kept:note/${String(node.attrs?.id ?? '')})`,
});

export const CollectionTag = Mention.extend({
  name: COLLECTION_TAG,
  renderMarkdown: (node: { attrs?: Record<string, unknown> }) =>
    `[#${String(node.attrs?.label ?? '')}](kept:collection/${String(node.attrs?.id ?? '')})`,
});

/** A file chip inside a note (PDFs, documents, anything that isn't an image). */
export const FileAttachment = Node.create({
  name: FILE_ATTACHMENT,
  group: 'block',
  atom: true,
  draggable: true,
  addAttributes() {
    return {
      attachmentId: { default: null, parseHTML: (el) => el.getAttribute('data-attachment-id') },
      name: { default: 'file', parseHTML: (el) => el.getAttribute('data-name') },
      mime: { default: '', parseHTML: (el) => el.getAttribute('data-mime') },
      bytes: { default: 0, parseHTML: (el) => Number(el.getAttribute('data-bytes') ?? 0) },
    };
  },
  parseHTML() {
    return [{ tag: 'div[data-type="fileAttachment"]' }];
  },
  renderHTML({ HTMLAttributes, node }) {
    return [
      'div',
      mergeAttributes(HTMLAttributes, {
        'data-type': 'fileAttachment',
        'data-attachment-id': node.attrs.attachmentId,
        'data-name': node.attrs.name,
        'data-mime': node.attrs.mime,
        'data-bytes': node.attrs.bytes,
        class: 'file-chip',
      }),
      `📎 ${node.attrs.name}`,
    ];
  },
  renderMarkdown: (node: { attrs?: Record<string, unknown> }) =>
    `[📎 ${String(node.attrs?.name ?? 'file')}](kept:attachment/${String(node.attrs?.attachmentId ?? '')})\n\n`,
});

/**
 * Markdown shortcuts that Mem has and Tiptap doesn't out of the box:
 * `1 ` numbered list, `| ` table, `--- ` divider, and Return-twice to leave a quote.
 */
export const KeptMarkdownShortcuts = Extension.create({
  name: 'keptMarkdownShortcuts',
  addInputRules() {
    const editor = this.editor;
    return [
      new InputRule({
        find: /^(\d+)\s$/,
        handler: ({ range, match, chain }) => {
          const start = Number(match[1]);
          chain().deleteRange(range).toggleOrderedList().updateAttributes('orderedList', { start }).run();
        },
      }),
      new InputRule({
        find: /^\|\s$/,
        handler: ({ range, chain }) => {
          chain().deleteRange(range).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run();
        },
      }),
      new InputRule({
        find: /^---\s$/,
        handler: ({ range, chain }) => {
          if (!editor) return;
          chain().deleteRange(range).setHorizontalRule().run();
        },
      }),
    ];
  },
  addKeyboardShortcuts() {
    return {
      Enter: ({ editor }) => exitEmptyBlockquote(editor),
    };
  },
});

function exitEmptyBlockquote(editor: Editor): boolean {
  const { $from, empty } = editor.state.selection;
  if (!empty) return false;
  const parent = $from.parent;
  if (parent.type.name !== 'paragraph' || parent.content.size > 0) return false;
  if ($from.depth < 2) return false;
  const grand = $from.node(-1);
  if (grand.type.name !== 'blockquote') return false;
  return editor.chain().lift('blockquote').run();
}

export function baseExtensions(hooks: EditorHooks = {}): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: { levels: [1, 2, 3, 4, 5, 6] },
      link: { openOnClick: false, autolink: true, protocols: ['kept'] },
      trailingNode: false,
      horizontalRule: false,
    }),
    // Mem's divider is `--- ` (with the space); Kept's own rule below handles it.
    HorizontalRule.extend({ addInputRules: () => [] }),
    TaskList,
    TaskItem.configure({ nested: true }),
    TableKit.configure({ table: { resizable: false } }),
    Image.configure({ allowBase64: true }),
    FileAttachment,
    NoteMention.configure({
      HTMLAttributes: { class: 'mention note-mention' },
      renderText: ({ node }) => `@${node.attrs.label ?? ''}`,
      renderHTML: ({ node }) => [
        'span',
        { 'data-type': NOTE_MENTION, 'data-id': node.attrs.id, 'data-label': node.attrs.label, class: 'mention note-mention' },
        `@${node.attrs.label ?? ''}`,
      ],
      suggestion: { char: '@', pluginKey: notePluginKey, allowSpaces: true, ...hooks.noteSuggestion },
    }),
    CollectionTag.configure({
      HTMLAttributes: { class: 'mention collection-tag' },
      renderText: ({ node }) => `#${node.attrs.label ?? ''}`,
      renderHTML: ({ node }) => [
        'span',
        { 'data-type': COLLECTION_TAG, 'data-id': node.attrs.id, 'data-label': node.attrs.label, class: 'mention collection-tag' },
        `#${node.attrs.label ?? ''}`,
      ],
      suggestion: { char: '#', pluginKey: tagPluginKey, allowSpaces: false, ...hooks.tagSuggestion },
    }),
    KeptMarkdownShortcuts,
  ];
}
