'use client';
import { useEffect } from 'react';
import { useLiveMaybe, runtime } from '@/lib/runtime';
import { copyNoteLink, createNote, createNoteFromText, openPinned, organize, togglePin, trashNotes } from '@/lib/actions';
import { matchShortcut, isEditableTarget } from '@/lib/shortcuts';
import { getHandle } from '@/state/handles';
import { closeDialog, getUi, notYet, openDialog, setMobileSidebar, useUi } from '@/state/ui';
import {
  activateTabIndex, activeView, closeActiveTab, createOrSwitchPane, getWorkspace, goBack, goForward, moveActiveToOtherPane, openView, setRightPanelTab,
  toggleFocused, toggleRightPanel, toggleSidebar, useWorkspace,
} from '@/state/workspace';
import { Sidebar } from './Sidebar';
import { Pane } from './Pane';
import { DialogHost } from './Dialogs';
import { SuggestionPopup } from './editor/SuggestionPopup';
import { IconChat, IconPanelRight, IconSparkle, IconX } from './Icons';

function activeTabId(): string | undefined {
  const ws = getWorkspace();
  const pane = ws.panes[ws.activePane];
  return pane?.activeTabId;
}

function handleShortcut(e: KeyboardEvent): void {
  if (getUi().dialog) return; // dialogs handle their own keys
  const target = e.target;
  const editable = isEditableTarget(target);
  const handle = getHandle(activeTabId());

  // List navigation (J/K/X/Space/Enter…) when not typing.
  if (handle?.kind === 'list' && !editable && handle.onKey(e)) {
    e.preventDefault();
    e.stopPropagation();
    return;
  }

  if (e.key === 'Escape' && !e.metaKey && !e.ctrlKey) {
    if (handle?.kind === 'note' && (handle.closeFind() || handle.closeHistory())) {
      e.preventDefault();
      return;
    }
    if (getUi().mobileSidebar) setMobileSidebar(false);
    return;
  }

  const m = matchShortcut(e);
  if (!m) return;
  // Cmd+K with text selected in the editor creates a link instead of searching.
  if (m.action === 'search' && handle?.kind === 'note' && handle.hasTextSelection()) return;

  const view = activeView();
  const noteId = view.kind === 'note' ? view.id : null;
  const listSel = handle?.kind === 'list' ? handle.selectedIds() : [];
  let handled = true;
  switch (m.action) {
    case 'newNote':
      void createNote();
      break;
    case 'voiceNote':
      notYet('Voice notes');
      break;
    case 'search':
      openDialog({ kind: 'search' });
      break;
    case 'chat':
      if (listSel.length) notYet('Chat with selected notes');
      else setRightPanelTab('chat');
      break;
    case 'headsUp':
      toggleRightPanel('headsup');
      break;
    case 'shortcuts':
      openDialog({ kind: 'shortcuts' });
      break;
    case 'organize':
      if (noteId) organize([noteId]);
      else if (listSel.length) organize(listSel);
      else handled = false;
      break;
    case 'autoOrganize':
      notYet('Auto-organize');
      break;
    case 'trash':
      if (noteId) void trashNotes([noteId]);
      else handled = false;
      break;
    case 'back':
      goBack();
      break;
    case 'forward':
      goForward();
      break;
    case 'home':
      openView({ kind: 'home' });
      break;
    case 'collections':
      openView({ kind: 'collections' });
      break;
    case 'settings':
      openView({ kind: 'settings' });
      break;
    case 'closeTab':
      closeActiveTab();
      break;
    case 'tabN':
      activateTabIndex(m.n ?? 1);
      break;
    case 'pinnedN':
      void openPinned(m.n ?? 1);
      break;
    case 'splitPane':
      createOrSwitchPane();
      break;
    case 'moveToOtherPane':
      moveActiveToOtherPane();
      break;
    case 'toggleRight':
      toggleRightPanel();
      break;
    case 'toggleSidebar':
      toggleSidebar();
      break;
    case 'focused':
      toggleFocused();
      break;
    case 'cleanUp':
    case 'cleanUpOrganize':
    case 'toggleVoicePanel':
    case 'acceptChanges':
      notYet(m.action === 'cleanUpOrganize' ? 'Clean Up + Auto-organize' : m.action === 'toggleVoicePanel' ? 'The Voice / Clean Up panel' : 'Clean Up');
      break;
    case 'copyLink':
      if (noteId) void copyNoteLink(noteId);
      else handled = false;
      break;
    case 'pin':
      if (noteId) void togglePin('note', noteId);
      else if (view.kind === 'collection') void togglePin('collection', view.id);
      else handled = false;
      break;
    case 'find':
      if (handle?.kind === 'note') handle.find();
      else handled = false;
      break;
    case 'findNext':
      if (handle?.kind === 'note') handle.findNext();
      else handled = false;
      break;
    case 'findPrev':
      if (handle?.kind === 'note') handle.findPrev();
      else handled = false;
      break;
    default:
      handled = false;
  }
  if (handled) {
    e.preventDefault();
    e.stopPropagation();
  }
}

function RightPanel() {
  const ws = useWorkspace();
  const ctx = ws.context;
  const title = useLiveMaybe(
    async (r) => {
      if (ctx?.kind === 'note') return (await r.getNote(ctx.id))?.title || 'Untitled';
      if (ctx?.kind === 'collection') return (await r.getCollection(ctx.id))?.name ?? null;
      return null;
    },
    [ctx?.kind, ctx && 'id' in ctx ? ctx.id : ''],
  );
  return (
    <aside className="right-panel" aria-label="Kept panel" data-testid="right-panel">
      <header className="rp-head">
        <div className="seg">
          <button type="button" className={ws.rightPanelTab === 'headsup' ? 'on' : ''} onClick={() => setRightPanelTab('headsup')}>
            <IconSparkle size={14} /> Heads Up
          </button>
          <button type="button" className={ws.rightPanelTab === 'chat' ? 'on' : ''} onClick={() => setRightPanelTab('chat')}>
            <IconChat size={14} /> Chat
          </button>
        </div>
        <button type="button" className="icon-btn" aria-label="Close panel" onClick={() => toggleRightPanel()}>
          <IconX />
        </button>
      </header>
      <div className="rp-body">
        {title && <div className="context-chip">{ctx?.kind === 'collection' ? '#' : '↗'} {title}</div>}
        <div className="rp-empty">
          <IconSparkle size={22} />
          <p>
            <strong>{ws.rightPanelTab === 'headsup' ? 'Heads Up' : 'Chat with your notes'}</strong>
          </p>
          <p className="muted small">
            {ws.rightPanelTab === 'headsup'
              ? 'Related notes, meeting timelines and collections for the open note arrive with AI in phase 2.'
              : 'Ask Kept about your notes, create and edit them by chat — arrives with AI in phase 2.'}
          </p>
        </div>
      </div>
      <div className="rp-input">
        <input disabled placeholder="Tell or ask Kept something" aria-label="Tell or ask Kept something" title="Needs AI (phase 2)" />
      </div>
    </aside>
  );
}

export function Workspace() {
  const ws = useWorkspace();
  const ui = useUi();

  useEffect(() => {
    window.addEventListener('keydown', handleShortcut, true);
    // Paste to create: Cmd+V on a list (not while typing) makes a note from the clipboard.
    const onPaste = (e: ClipboardEvent) => {
      if (getUi().dialog || isEditableTarget(e.target) || isEditableTarget(document.activeElement)) return;
      const v = activeView();
      if (!['home', 'collection', 'search', 'imported', 'collections'].includes(v.kind)) return;
      const text = e.clipboardData?.getData('text/plain') ?? '';
      if (!text.trim()) return;
      e.preventDefault();
      void createNoteFromText(text);
    };
    window.addEventListener('paste', onPaste);
    return () => {
      window.removeEventListener('keydown', handleShortcut, true);
      window.removeEventListener('paste', onPaste);
    };
  }, []);

  // ?note=<id> links (Copy link) open the note.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const id = params.get('note');
    if (id) {
      void runtime()
        .repo.getNote(id)
        .then((n) => n && openView({ kind: 'note', id }));
      window.history.replaceState(null, '', window.location.pathname);
    }
  }, []);

  const showSidebar = ws.sidebarOpen && !ws.focused;
  const showRight = ws.rightPanelOpen && !ws.focused;

  return (
    <div className={`workspace${ws.focused ? ' focused' : ''}${ui.mobileSidebar ? ' mobile-sidebar-open' : ''}`} data-testid="workspace">
      {(showSidebar || ui.mobileSidebar) && <Sidebar />}
      {ui.mobileSidebar && <div className="mobile-scrim" onClick={() => setMobileSidebar(false)} />}
      <main className={`panes panes-${ws.panes.length}`}>
        {ws.panes.map((p, i) => (
          <Pane key={p.id} pane={p} index={i} />
        ))}
      </main>
      {showRight && <RightPanel />}
      {!showRight && !ws.focused && (
        <button type="button" className="rp-toggle" aria-label="Open Heads Up and Chat panel" title="Heads Up & Chat (⌘\)" onClick={() => toggleRightPanel()}>
          <IconPanelRight />
        </button>
      )}
      <SuggestionPopup />
      <DialogHost />
      {ui.dialog === null ? null : <span hidden onClick={closeDialog} />}
    </div>
  );
}
