import { beforeEach, describe, expect, it } from 'vitest';
import { matchShortcut, SHORTCUTS } from '@/lib/shortcuts';
import {
  closeAllInPane, closeTab, getWorkspace, loadWorkspace, moveActiveToOtherPane, openInOtherPane, openView, resetWorkspaceForTests,
} from '@/state/workspace';

const key = (k: string, code: string, mods: Partial<KeyboardEventInit> = {}) => new KeyboardEvent('keydown', { key: k, code, ...mods });

describe('keyboard shortcut table', () => {
  it('covers every row of the reference table (Mac and Windows)', () => {
    const labels = SHORTCUTS.map((s) => s.label);
    for (const l of ['New note', 'New note via paste', 'Search', 'Go to pinned item 1–9', 'Toggle focused view', 'Find previous', 'Strikethrough', 'Extend selection']) {
      expect(labels).toContain(l);
    }
    expect(SHORTCUTS.length).toBeGreaterThanOrEqual(55);
  });

  it('matches Mac desktop and web variants', () => {
    expect(matchShortcut(key('n', 'KeyN', { ctrlKey: true }), 'mac')).toEqual({ action: 'newNote' });
    expect(matchShortcut(key('n', 'KeyN', { metaKey: true }), 'mac')).toEqual({ action: 'newNote' });
    expect(matchShortcut(key('3', 'Digit3', { metaKey: true, ctrlKey: true }), 'mac')).toEqual({ action: 'pinnedN', n: 3 });
    expect(matchShortcut(key('2', 'Digit2', { ctrlKey: true }), 'mac')).toEqual({ action: 'tabN', n: 2 });
    expect(matchShortcut(key('†', 'KeyT', { metaKey: true, altKey: true }), 'mac')).toEqual({ action: 'moveToOtherPane' });
    expect(matchShortcut(key('\\', 'Backslash', { metaKey: true, ctrlKey: true }), 'mac')).toEqual({ action: 'focused' });
    expect(matchShortcut(key('Backspace', 'Backspace', { metaKey: true, shiftKey: true }), 'mac')).toEqual({ action: 'trash' });
  });

  it('matches Windows desktop and web variants', () => {
    expect(matchShortcut(key('n', 'KeyN', { altKey: true }), 'win')).toEqual({ action: 'newNote' });
    expect(matchShortcut(key('!', 'Digit1', { ctrlKey: true, shiftKey: true }), 'win')).toEqual({ action: 'pinnedN', n: 1 });
    expect(matchShortcut(key('ArrowLeft', 'ArrowLeft', { altKey: true }), 'win')).toEqual({ action: 'back' });
    expect(matchShortcut(key('w', 'KeyW', { altKey: true }), 'win')).toEqual({ action: 'closeTab' });
    expect(matchShortcut(key('-', 'Minus', { ctrlKey: true, altKey: true }), 'win')).toEqual({ action: 'toggleSidebar' });
  });
});

describe('tabs and panes', () => {
  beforeEach(() => {
    localStorage.clear();
    resetWorkspaceForTests();
  });

  it('Accept: open A, Cmd+Click B → two panes; reload restores the tabs', () => {
    openView({ kind: 'note', id: 'A' });
    openInOtherPane({ kind: 'note', id: 'B' });
    const ws = getWorkspace();
    expect(ws.panes).toHaveLength(2);
    expect(ws.panes[0].tabs.map((t) => t.view.kind)).toEqual(['home', 'note']);
    expect(ws.panes[1].tabs.map((t) => t.view)).toContainEqual({ kind: 'note', id: 'B' });
    // "Reload": wipe memory state, then load from localStorage.
    const saved = localStorage.getItem('kept.workspace.v1');
    resetWorkspaceForTests();
    localStorage.setItem('kept.workspace.v1', saved!);
    loadWorkspace();
    const after = getWorkspace();
    expect(after.panes).toHaveLength(2);
    expect(after.panes[0].tabs.map((t) => t.view)).toContainEqual({ kind: 'note', id: 'A' });
    expect(after.panes[1].tabs.map((t) => t.view)).toContainEqual({ kind: 'note', id: 'B' });
  });

  it('closing all tabs in the second pane removes it; main keeps Home', () => {
    openView({ kind: 'note', id: 'A' });
    openInOtherPane({ kind: 'note', id: 'B' });
    closeAllInPane(1);
    expect(getWorkspace().panes).toHaveLength(1);
    closeAllInPane(0);
    expect(getWorkspace().panes[0].tabs.map((t) => t.view.kind)).toEqual(['home']);
    const home = getWorkspace().panes[0].tabs[0];
    closeTab(0, home.id);
    expect(getWorkspace().panes[0].tabs).toHaveLength(1);
  });

  it('moves the active note to the other pane', () => {
    openView({ kind: 'note', id: 'A' });
    moveActiveToOtherPane();
    const ws = getWorkspace();
    expect(ws.panes[0].tabs.map((t) => t.view.kind)).toEqual(['home']);
    expect(ws.panes[1].tabs.map((t) => t.view)).toContainEqual({ kind: 'note', id: 'A' });
  });

  it('new notes open in the last-clicked pane', () => {
    openInOtherPane({ kind: 'note', id: 'B' });
    expect(getWorkspace().activePane).toBe(1);
    openView({ kind: 'note', id: 'C' });
    expect(getWorkspace().panes[1].tabs.map((t) => t.view)).toContainEqual({ kind: 'note', id: 'C' });
  });
});
