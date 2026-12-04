'use client';
/**
 * Bridges Tiptap's suggestion plugin (for `@`, `#` and `/`) to one React popup.
 */
import { useSyncExternalStore } from 'react';
import type { SuggestionKeyDownProps, SuggestionProps } from '@tiptap/suggestion';

export interface SuggestItem {
  id: string;
  label: string;
  hint?: string;
  icon?: string;
  /** Section heading shown above the first item of a group. */
  group?: string;
  run: () => void | Promise<void>;
}

export interface SuggestState {
  open: boolean;
  kind: '@' | '#' | '/' | null;
  items: SuggestItem[];
  index: number;
  rect: DOMRect | null;
  query: string;
}

let state: SuggestState = { open: false, kind: null, items: [], index: 0, rect: null, query: '' };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useSuggest(): SuggestState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

function set(patch: Partial<SuggestState>) {
  state = { ...state, ...patch };
  emit();
}

export function chooseSuggestion(i: number): void {
  const item = state.items[i];
  set({ open: false, items: [] });
  if (item) void item.run();
}

export function hoverSuggestion(i: number): void {
  set({ index: i });
}

/**
 * Builds the `render` lifecycle for a suggestion plugin. `toItems` turns the
 * plugin's (already-fetched) items into runnable rows bound to `props.command`.
 */
export function suggestionRenderer<T>(kind: '@' | '#' | '/', toItems: (items: T[], props: SuggestionProps<T>) => SuggestItem[]) {
  return () => {
    let latest: SuggestionProps<T> | null = null;
    const update = (props: SuggestionProps<T>) => {
      latest = props;
      const items = toItems(props.items, props);
      set({
        open: items.length > 0,
        kind,
        items,
        index: Math.min(state.kind === kind ? state.index : 0, Math.max(0, items.length - 1)),
        rect: props.clientRect?.() ?? null,
        query: props.query,
      });
    };
    return {
      onStart: (props: SuggestionProps<T>) => {
        state = { ...state, index: 0 };
        update(props);
      },
      onUpdate: update,
      onKeyDown: ({ event }: SuggestionKeyDownProps) => {
        if (!state.open || !latest) return false;
        if (event.key === 'ArrowDown') {
          set({ index: (state.index + 1) % state.items.length });
          return true;
        }
        if (event.key === 'ArrowUp') {
          set({ index: (state.index - 1 + state.items.length) % state.items.length });
          return true;
        }
        if (event.key === 'Enter' || event.key === 'Tab') {
          chooseSuggestion(state.index);
          return true;
        }
        if (event.key === 'Escape') {
          set({ open: false, items: [] });
          return true;
        }
        return false;
      },
      onExit: () => {
        latest = null;
        set({ open: false, items: [], kind: null, rect: null });
      },
    };
  };
}
