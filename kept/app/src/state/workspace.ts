'use client';
/**
 * Tabs, panes and navigation. Every opened note/collection/search/home view is
 * a tab; there can be two panes (main + second). Persisted to localStorage so a
 * reload restores the tabs.
 */
import { useSyncExternalStore } from 'react';
import type { SearchFilters } from '@/lib/types';

export type View =
  | { kind: 'home' }
  | { kind: 'note'; id: string }
  | { kind: 'collections' }
  | { kind: 'collection'; id: string }
  | { kind: 'search'; q: string; filters?: SearchFilters }
  | { kind: 'trash' }
  | { kind: 'templates' }
  | { kind: 'template'; id: string }
  | { kind: 'imports' }
  | { kind: 'imported'; noteIds: string[]; label: string }
  | { kind: 'settings' };

export interface Tab {
  id: string;
  view: View;
}

export interface Pane {
  id: string;
  tabs: Tab[];
  activeTabId: string;
}

export interface NavEntry {
  paneId: string;
  view: View;
}

export interface WorkspaceState {
  panes: Pane[];
  activePane: number;
  sidebarOpen: boolean;
  rightPanelOpen: boolean;
  rightPanelTab: 'headsup' | 'chat';
  focused: boolean;
  pinnedCollapsed: boolean;
  recentNoteIds: string[];
  back: NavEntry[];
  forward: NavEntry[];
  /** The last note or collection clicked; the right panel follows it. */
  context: View | null;
}

const STORAGE_KEY = 'kept.workspace.v1';
let counter = 0;
const tabId = () => `t${Date.now().toString(36)}${(counter++).toString(36)}`;

export function sameView(a: View, b: View): boolean {
  if (a.kind !== b.kind) return false;
  if ((a.kind === 'note' || a.kind === 'collection' || a.kind === 'template') && 'id' in b) return a.id === b.id;
  if (a.kind === 'search' && b.kind === 'search') return a.q === b.q;
  if (a.kind === 'imported' && b.kind === 'imported') return a.noteIds.join() === b.noteIds.join();
  return true;
}

function homeTab(): Tab {
  return { id: tabId(), view: { kind: 'home' } };
}

function initial(): WorkspaceState {
  const home = homeTab();
  return {
    panes: [{ id: 'main', tabs: [home], activeTabId: home.id }],
    activePane: 0,
    sidebarOpen: true,
    rightPanelOpen: false,
    rightPanelTab: 'headsup',
    focused: false,
    pinnedCollapsed: false,
    recentNoteIds: [],
    back: [],
    forward: [],
    context: null,
  };
}

let state: WorkspaceState = initial();
const listeners = new Set<() => void>();
let loaded = false;

function emit() {
  if (typeof window !== 'undefined') {
    try {
      const { back: _b, forward: _f, ...persist } = state;
      void _b;
      void _f;
      localStorage.setItem(STORAGE_KEY, JSON.stringify(persist));
    } catch {
      /* storage full or unavailable */
    }
  }
  listeners.forEach((l) => l());
}

function set(next: WorkspaceState) {
  state = next;
  emit();
}

export function loadWorkspace(): void {
  if (loaded || typeof window === 'undefined') return;
  loaded = true;
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Partial<WorkspaceState>;
    if (!Array.isArray(parsed.panes) || parsed.panes.length === 0) return;
    const panes = parsed.panes.slice(0, 2).filter((p) => Array.isArray(p.tabs) && p.tabs.length > 0);
    if (!panes.length) return;
    // Main pane always keeps its Home tab first.
    if (!panes[0].tabs.some((t) => t.view.kind === 'home')) panes[0].tabs.unshift(homeTab());
    panes[0].id = 'main';
    if (panes[1]) panes[1].id = 'second';
    for (const p of panes) if (!p.tabs.some((t) => t.id === p.activeTabId)) p.activeTabId = p.tabs[0].id;
    state = {
      ...initial(),
      ...parsed,
      panes,
      activePane: Math.min(parsed.activePane ?? 0, panes.length - 1),
      back: [],
      forward: [],
    };
  } catch {
    /* corrupted state: start fresh */
  }
}

export function getWorkspace(): WorkspaceState {
  return state;
}

export function useWorkspace(): WorkspaceState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
    () => state,
  );
}

export function resetWorkspaceForTests(): void {
  loaded = false;
  state = initial();
  emit();
}

// ───────────────────────── helpers ─────────────────────────

function clonePanes(): Pane[] {
  return state.panes.map((p) => ({ ...p, tabs: [...p.tabs] }));
}

export function activeView(s: WorkspaceState = state): View {
  const pane = s.panes[s.activePane] ?? s.panes[0];
  return (pane.tabs.find((t) => t.id === pane.activeTabId) ?? pane.tabs[0]).view;
}

function currentEntry(): NavEntry {
  const pane = state.panes[state.activePane] ?? state.panes[0];
  return { paneId: pane.id, view: activeView() };
}

function withHistory(next: WorkspaceState, record: boolean): WorkspaceState {
  if (!record) return next;
  const before = currentEntry();
  const after = { paneId: next.panes[next.activePane].id, view: activeView(next) };
  if (before.paneId === after.paneId && sameView(before.view, after.view)) return next;
  return { ...next, back: [...state.back.slice(-49), before], forward: [] };
}

function contextFor(view: View, prev: View | null): View | null {
  return view.kind === 'note' || view.kind === 'collection' ? view : prev;
}

function remember(view: View, recent: string[]): string[] {
  if (view.kind !== 'note') return recent;
  return [view.id, ...recent.filter((id) => id !== view.id)].slice(0, 12);
}

// ───────────────────────── actions ─────────────────────────

export interface OpenOptions {
  /** Target pane index. Defaults to the active (last-clicked) pane. */
  pane?: number;
  /** Replace the active tab's view instead of opening a new tab. */
  replace?: boolean;
  record?: boolean;
}

export function openView(view: View, opts: OpenOptions = {}): void {
  const panes = clonePanes();
  const paneIndex = Math.min(opts.pane ?? state.activePane, panes.length - 1);
  const pane = panes[paneIndex];
  const existing = pane.tabs.find((t) => sameView(t.view, view));
  if (existing) {
    pane.activeTabId = existing.id;
  } else if (opts.replace) {
    const i = pane.tabs.findIndex((t) => t.id === pane.activeTabId);
    const tab = { id: tabId(), view };
    if (i >= 0 && !(paneIndex === 0 && pane.tabs[i].view.kind === 'home')) pane.tabs[i] = tab;
    else pane.tabs.push(tab);
    pane.activeTabId = tab.id;
  } else {
    const tab = { id: tabId(), view };
    const i = pane.tabs.findIndex((t) => t.id === pane.activeTabId);
    pane.tabs.splice(i + 1, 0, tab);
    pane.activeTabId = tab.id;
  }
  set(
    withHistory(
      {
        ...state,
        panes,
        activePane: paneIndex,
        context: contextFor(view, state.context),
        recentNoteIds: remember(view, state.recentNoteIds),
        focused: state.focused,
      },
      opts.record !== false,
    ),
  );
}

/** Cmd+Click / Cmd+Enter: open in the other pane, creating the second pane if needed. */
export function openInOtherPane(view: View): void {
  if (state.panes.length === 1) {
    const tab = { id: tabId(), view };
    const home = homeTab();
    const second: Pane = { id: 'second', tabs: [home, tab], activeTabId: tab.id };
    set(
      withHistory(
        {
          ...state,
          panes: [...clonePanes(), second],
          activePane: 1,
          context: contextFor(view, state.context),
          recentNoteIds: remember(view, state.recentNoteIds),
        },
        true,
      ),
    );
    return;
  }
  openView(view, { pane: state.activePane === 0 ? 1 : 0 });
}

export function activateTab(paneIndex: number, id: string): void {
  const panes = clonePanes();
  const pane = panes[paneIndex];
  if (!pane) return;
  const tab = pane.tabs.find((t) => t.id === id);
  if (!tab) return;
  pane.activeTabId = id;
  set(
    withHistory(
      { ...state, panes, activePane: paneIndex, context: contextFor(tab.view, state.context), recentNoteIds: remember(tab.view, state.recentNoteIds) },
      true,
    ),
  );
}

export function activateTabIndex(n: number): void {
  const pane = state.panes[state.activePane];
  const tab = n >= 9 ? pane.tabs.at(-1) : pane.tabs[n - 1];
  if (tab) activateTab(state.activePane, tab.id);
}

export function setActivePane(i: number): void {
  if (i === state.activePane || !state.panes[i]) return;
  const pane = state.panes[i];
  const view = (pane.tabs.find((t) => t.id === pane.activeTabId) ?? pane.tabs[0]).view;
  set({ ...state, activePane: i, context: contextFor(view, state.context) });
}

export function closeTab(paneIndex: number, id: string): void {
  const panes = clonePanes();
  const pane = panes[paneIndex];
  if (!pane) return;
  const i = pane.tabs.findIndex((t) => t.id === id);
  if (i < 0) return;
  if (paneIndex === 0 && pane.tabs[i].view.kind === 'home' && pane.tabs.filter((t) => t.view.kind === 'home').length === 1) return;
  pane.tabs.splice(i, 1);
  if (pane.tabs.length === 0) {
    if (paneIndex === 1) {
      panes.splice(1, 1);
      set({ ...state, panes, activePane: 0 });
      return;
    }
    pane.tabs.push(homeTab());
  }
  if (pane.activeTabId === id) pane.activeTabId = (pane.tabs[i] ?? pane.tabs[i - 1] ?? pane.tabs[0]).id;
  set({ ...state, panes });
}

export function closeActiveTab(): void {
  const pane = state.panes[state.activePane];
  closeTab(state.activePane, pane.activeTabId);
}

/** The X at the top right of a pane: close every tab. Second pane disappears; main keeps Home. */
export function closeAllInPane(paneIndex: number): void {
  const panes = clonePanes();
  if (paneIndex === 1) {
    panes.splice(1, 1);
    set({ ...state, panes, activePane: 0 });
    return;
  }
  const keepHome = panes[0].tabs.find((t) => t.view.kind === 'home') ?? homeTab();
  panes[0] = { ...panes[0], tabs: [keepHome], activeTabId: keepHome.id };
  set({ ...state, panes, activePane: 0 });
}

/** Cmd+. : create the second pane (with Home) or switch between panes. */
export function createOrSwitchPane(): void {
  if (state.panes.length === 1) {
    const home = homeTab();
    set({ ...state, panes: [...clonePanes(), { id: 'second', tabs: [home], activeTabId: home.id }], activePane: 1 });
  } else {
    setActivePane(state.activePane === 0 ? 1 : 0);
  }
}

/** Drag a tab within a pane or to the other pane. */
export function moveTab(fromPane: number, id: string, toPane: number, toIndex: number): void {
  const panes = clonePanes();
  const src = panes[fromPane];
  let dst = panes[toPane];
  const i = src.tabs.findIndex((t) => t.id === id);
  if (i < 0) return;
  const [tab] = src.tabs.splice(i, 1);
  if (!dst) {
    dst = { id: 'second', tabs: [homeTab()], activeTabId: '' };
    panes.push(dst);
    toPane = panes.length - 1;
  }
  let index = toIndex;
  if (fromPane === toPane && i < toIndex) index -= 1;
  dst.tabs.splice(Math.max(0, Math.min(index, dst.tabs.length)), 0, tab);
  dst.activeTabId = tab.id;
  if (src.tabs.length === 0) {
    if (fromPane === 1) panes.splice(1, 1);
    else src.tabs.push(homeTab());
  }
  if (src.activeTabId === id && src.tabs.length) src.activeTabId = src.tabs[Math.max(0, i - 1)].id;
  if (fromPane === 0 && !panes[0].tabs.some((t) => t.view.kind === 'home')) panes[0].tabs.unshift(homeTab());
  set({ ...state, panes, activePane: Math.min(toPane, panes.length - 1) });
}

/** Cmd+Option+T: move the active tab to the other pane. */
export function moveActiveToOtherPane(): void {
  const pane = state.panes[state.activePane];
  const tab = pane.tabs.find((t) => t.id === pane.activeTabId);
  if (!tab || (state.activePane === 0 && tab.view.kind === 'home')) return;
  const to = state.activePane === 0 ? 1 : 0;
  const dstLen = state.panes[to]?.tabs.length ?? 1;
  moveTab(state.activePane, tab.id, to, dstLen);
}

export function goBack(): void {
  const entry = state.back.at(-1);
  if (!entry) return;
  const cur = currentEntry();
  const back = state.back.slice(0, -1);
  const paneIndex = Math.max(0, state.panes.findIndex((p) => p.id === entry.paneId));
  openView(entry.view, { pane: paneIndex, record: false });
  set({ ...state, back, forward: [...state.forward, cur] });
}

export function goForward(): void {
  const entry = state.forward.at(-1);
  if (!entry) return;
  const cur = currentEntry();
  const forward = state.forward.slice(0, -1);
  const paneIndex = Math.max(0, state.panes.findIndex((p) => p.id === entry.paneId));
  openView(entry.view, { pane: paneIndex, record: false });
  set({ ...state, forward, back: [...state.back, cur] });
}

export function toggleSidebar(): void {
  set({ ...state, sidebarOpen: !state.sidebarOpen });
}
export function toggleRightPanel(tab?: 'headsup' | 'chat'): void {
  if (tab && state.rightPanelOpen && state.rightPanelTab !== tab) set({ ...state, rightPanelTab: tab });
  else set({ ...state, rightPanelOpen: !state.rightPanelOpen, rightPanelTab: tab ?? state.rightPanelTab });
}
export function setRightPanelTab(tab: 'headsup' | 'chat'): void {
  set({ ...state, rightPanelTab: tab, rightPanelOpen: true });
}
export function toggleFocused(): void {
  set({ ...state, focused: !state.focused });
}
export function setPinnedCollapsed(v: boolean): void {
  set({ ...state, pinnedCollapsed: v });
}

/** Remove tabs for notes/collections that no longer exist (deleted or trashed elsewhere). */
export function closeViewsFor(kind: 'note' | 'collection', ids: string[]): void {
  const drop = new Set(ids);
  let changed = false;
  const panes = clonePanes()
    .map((p, idx) => {
      const tabs = p.tabs.filter((t) => !(t.view.kind === kind && drop.has((t.view as { id: string }).id)));
      if (tabs.length !== p.tabs.length) changed = true;
      if (tabs.length === 0) return idx === 0 ? { ...p, tabs: [homeTab()], activeTabId: '' } : null;
      return { ...p, tabs };
    })
    .filter((p): p is Pane => !!p);
  if (!changed) return;
  for (const p of panes) if (!p.tabs.some((t) => t.id === p.activeTabId)) p.activeTabId = p.tabs.at(-1)!.id;
  set({
    ...state,
    panes,
    activePane: Math.min(state.activePane, panes.length - 1),
    recentNoteIds: kind === 'note' ? state.recentNoteIds.filter((id) => !drop.has(id)) : state.recentNoteIds,
  });
}
