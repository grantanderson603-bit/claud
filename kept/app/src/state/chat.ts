'use client';
/** Which chat is open, and context handed to it from elsewhere (bulk "Chat", Cmd+J). */
import { useSyncExternalStore } from 'react';
import { setRightPanelTab } from './workspace';

export interface ChatRequest {
  /** Start a new chat with these notes/collections attached. */
  notes: { id: string; title: string }[];
  collections: { id: string; name: string }[];
  seq: number;
}

interface ChatUiState {
  chatId: string | null;
  request: ChatRequest | null;
  focusSeq: number;
}

const KEY = 'kept.chat.current';
let state: ChatUiState = { chatId: null, request: null, focusSeq: 0 };
let loaded = false;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function load() {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  state = { ...state, chatId: localStorage.getItem(KEY) };
}

export function useChatUi(): ChatUiState {
  load();
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

export function setChatId(id: string | null): void {
  state = { ...state, chatId: id };
  if (typeof window !== 'undefined') {
    if (id) localStorage.setItem(KEY, id);
    else localStorage.removeItem(KEY);
  }
  emit();
}

let seq = 0;
/** Open Chat in the right panel with these notes/collections as context (new chat). */
export function chatWith(notes: ChatRequest['notes'], collections: ChatRequest['collections'] = []): void {
  state = { ...state, request: { notes, collections, seq: ++seq } };
  emit();
  setRightPanelTab('chat');
}

export function consumeChatRequest(): ChatRequest | null {
  const r = state.request;
  if (r) {
    state = { ...state, request: null };
    emit();
  }
  return r;
}

export function focusChat(): void {
  setRightPanelTab('chat');
  state = { ...state, focusSeq: state.focusSeq + 1 };
  emit();
}
