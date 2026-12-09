'use client';
/** Transient UI: dialogs, toasts, the open suggestion popup. Not persisted. */
import { useSyncExternalStore } from 'react';

export type Dialog =
  | { kind: 'search'; initial?: string }
  | { kind: 'organize'; noteIds: string[] }
  | { kind: 'shortcuts' }
  | { kind: 'preview'; noteId: string }
  | { kind: 'prompt'; title: string; label: string; placeholder?: string; initial?: string; confirm: string; resolve: (v: string | null) => void }
  | { kind: 'confirm'; title: string; body: string; confirm: string; danger?: boolean; resolve: (ok: boolean) => void }
  | { kind: 'templatePicker'; resolve: (templateId: string | null) => void }
  | { kind: 'lightbox'; attachmentId: string; page?: number | null }
  | { kind: 'attach'; resolve: (picked: { notes: { id: string; title: string }[]; collections: { id: string; name: string }[] } | null) => void };

export interface Toast {
  id: number;
  text: string;
  action?: { label: string; run: () => void };
  tone?: 'info' | 'error';
}

interface UiState {
  dialog: Dialog | null;
  toasts: Toast[];
  mobileSidebar: boolean;
}

let state: UiState = { dialog: null, toasts: [], mobileSidebar: false };
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function useUi(): UiState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

export function getUi(): UiState {
  return state;
}

export function openDialog(d: Dialog): void {
  state = { ...state, dialog: d };
  emit();
}

export function closeDialog(): void {
  const d = state.dialog;
  state = { ...state, dialog: null };
  emit();
  if (d?.kind === 'prompt') d.resolve(null);
  if (d?.kind === 'confirm') d.resolve(false);
  if (d?.kind === 'templatePicker') d.resolve(null);
  if (d?.kind === 'attach') d.resolve(null);
}

/** Close without resolving (the dialog already resolved itself). */
export function dismissDialog(): void {
  state = { ...state, dialog: null };
  emit();
}

let toastId = 0;
export function toast(text: string, opts: { action?: Toast['action']; tone?: Toast['tone']; ms?: number } = {}): void {
  const t: Toast = { id: ++toastId, text, action: opts.action, tone: opts.tone };
  state = { ...state, toasts: [...state.toasts.slice(-3), t] };
  emit();
  setTimeout(() => {
    state = { ...state, toasts: state.toasts.filter((x) => x.id !== t.id) };
    emit();
  }, opts.ms ?? 5000);
}

export function dropToast(id: number): void {
  state = { ...state, toasts: state.toasts.filter((x) => x.id !== id) };
  emit();
}

export function setMobileSidebar(open: boolean): void {
  state = { ...state, mobileSidebar: open };
  emit();
}

export function prompt(title: string, label: string, opts: { placeholder?: string; initial?: string; confirm?: string } = {}): Promise<string | null> {
  return new Promise((resolve) =>
    openDialog({ kind: 'prompt', title, label, placeholder: opts.placeholder, initial: opts.initial, confirm: opts.confirm ?? 'OK', resolve }),
  );
}

export function confirmDialog(title: string, body: string, confirm = 'Confirm', danger = false): Promise<boolean> {
  return new Promise((resolve) => openDialog({ kind: 'confirm', title, body, confirm, danger, resolve }));
}

export function pickTemplate(): Promise<string | null> {
  return new Promise((resolve) => openDialog({ kind: 'templatePicker', resolve }));
}

/** P2+ features answer honestly instead of faking output. */
export function notYet(feature: string, phase = 'the AI update (phase 2)'): void {
  toast(`${feature} arrives with ${phase}.`);
}
