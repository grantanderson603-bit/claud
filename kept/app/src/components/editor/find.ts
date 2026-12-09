/** Find in note (Cmd+F, next Cmd+G, previous Cmd+E): highlights every match. */
import { Extension } from '@tiptap/core';
import { Plugin, PluginKey, type EditorState } from '@tiptap/pm/state';
import { Decoration, DecorationSet } from '@tiptap/pm/view';
import type { Node as PMNode } from '@tiptap/pm/model';

export interface FindState {
  query: string;
  matches: { from: number; to: number }[];
  index: number;
}

export const findKey = new PluginKey<FindState>('keptFind');

export function findMatches(doc: PMNode, query: string): { from: number; to: number }[] {
  const out: { from: number; to: number }[] = [];
  const q = query.toLowerCase();
  if (!q) return out;
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    // Concatenate the block's text with positions so matches can span marks.
    let text = '';
    const map: number[] = [];
    node.forEach((child, offset) => {
      if (child.isText) {
        for (let i = 0; i < child.text!.length; i++) map.push(pos + 1 + offset + i);
        text += child.text!;
      } else {
        map.push(-1);
        text += '￼';
      }
    });
    const lower = text.toLowerCase();
    let i = lower.indexOf(q);
    while (i >= 0) {
      const from = map[i];
      const to = map[i + q.length - 1];
      if (from >= 0 && to >= 0) out.push({ from, to: to + 1 });
      i = lower.indexOf(q, i + q.length);
    }
    return false;
  });
  return out;
}

export function getFindState(state: EditorState): FindState | undefined {
  return findKey.getState(state);
}

export const FindInNote = Extension.create({
  name: 'keptFind',
  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findKey,
        state: {
          init: () => ({ query: '', matches: [], index: 0 }),
          apply(tr, prev) {
            const meta = tr.getMeta(findKey) as Partial<FindState> | undefined;
            if (meta) {
              const query = meta.query ?? prev.query;
              const matches = findMatches(tr.doc, query);
              const index = matches.length ? (((meta.index ?? 0) % matches.length) + matches.length) % matches.length : 0;
              return { query, matches, index };
            }
            if (tr.docChanged && prev.query) {
              const matches = findMatches(tr.doc, prev.query);
              return { ...prev, matches, index: Math.min(prev.index, Math.max(0, matches.length - 1)) };
            }
            return prev;
          },
        },
        props: {
          decorations(state) {
            const s = findKey.getState(state);
            if (!s || !s.query || !s.matches.length) return DecorationSet.empty;
            return DecorationSet.create(
              state.doc,
              s.matches.map((m, i) => Decoration.inline(m.from, m.to, { class: i === s.index ? 'find-match find-current' : 'find-match' })),
            );
          },
        },
      }),
    ];
  },
});
