'use client';
/**
 * The open note or list in each pane registers a handle so global keyboard
 * shortcuts (Cmd+F, Cmd+O, Cmd+Shift+P, X/J/K…) reach the right place.
 */
export interface NoteHandle {
  kind: 'note';
  noteId: string;
  find(): void;
  findNext(): void;
  findPrev(): void;
  closeFind(): boolean;
  closeHistory(): boolean;
  hasTextSelection(): boolean;
  /** Save pending edits now (before AI reads the note). */
  flush(): Promise<void>;
}

export interface ListHandle {
  kind: 'list';
  selectedIds(): string[];
  onKey(e: KeyboardEvent): boolean;
}

export type Handle = NoteHandle | ListHandle;

const handles = new Map<string, Handle>();

export function registerHandle(tabId: string, h: Handle): () => void {
  handles.set(tabId, h);
  return () => {
    if (handles.get(tabId) === h) handles.delete(tabId);
  };
}

export function getHandle(tabId: string | undefined): Handle | undefined {
  return tabId ? handles.get(tabId) : undefined;
}
