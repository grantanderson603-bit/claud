'use client';
import { useEffect } from 'react';
import { useLiveMaybe, runtime } from '@/lib/runtime';
import { copyNoteLink, createNote, createNoteFromText, openPinned, organize, togglePin, trashNotes } from '@/lib/actions';
import { matchShortcut, isEditableTarget } from '@/lib/shortcuts';
import { getHandle } from '@/state/handles';
import { closeDialog, getUi, openDialog, setMobileSidebar, useUi } from '@/state/ui';
import {
  activateTabIndex, activeView, closeActiveTab, createOrSwitchPane, getWorkspace, goBack, goForward, moveActiveToOtherPane, openView, setRightPanelTab,
  toggleFocused, toggleRightPanel, toggleSidebar, useWorkspace,
} from '@/state/workspace';
import { Sidebar } from './Sidebar';
import { Pane } from './Pane';
import { DialogHost } from './Dialogs';
import { ChatPanel } from './ChatPanel';
import { HeadsUpPanel } from './HeadsUpPanel';
import { chatWith, focusChat } from '@/state/chat';
import { aiUnavailable, autoOrganize, getReview, acceptReview, rejectReview, startCleanUp, startVoice } from '@/lib/aiActions';
import { SuggestionPopup } from './editor/SuggestionPopup';
import { IconChat, IconPanelRight, IconSparkle, IconX } from './Icons';

function activeTabId(): string | undefined {
  const ws = getWorkspace();
  const pane = ws.panes[ws.activePane];
  return pane?.activeTabId;
}

async function withFlush(handle: ReturnType<typeof getHandle>): Promise<void> {
  if (handle?.kind === 'note') await handle.flush();
}

async function chatWithNotes(ids: string[]): Promise<void> {
  const notes = await runtime().repo.listNotes({ ids });
  chatWith(notes.map((n) => ({ id: n.id, title: n.title || 'Untitled' })));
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
      if (!aiUnavailable()) void createNote({ inCollection: false }).then((id) => startVoice(id, 'new'));
      break;
    case 'search':
      openDialog({ kind: 'search' });
      break;
    case 'chat':
      if (listSel.length && handle?.kind === 'list') void chatWithNotes(listSel);
      else focusChat();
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
    case 'autoOrganize': {
      const ids = noteId ? [noteId] : listSel;
      if (!ids.length) handled = false;
      else if (!aiUnavailable()) void withFlush(handle).then(() => autoOrganize(ids));
      break;
    }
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
      if (!noteId) handled = false;
      else if (!aiUnavailable()) void withFlush(handle).then(() => startCleanUp(noteId, { organizeAfter: m.action === 'cleanUpOrganize' }));
      break;
    case 'toggleVoicePanel':
      if (!noteId) handled = false;
      else if (getReview(noteId)) rejectReview(noteId);
      else if (!aiUnavailable()) void withFlush(handle).then(() => startVoice(noteId));
      break;
    case 'acceptChanges':
      if (!noteId || getReview(noteId)?.phase !== 'review') handled = false;
      else void acceptReview(noteId);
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
  return (
    <aside className="right-panel" aria-label="Kept panel" data-testid="right-panel">
      <header className="rp-head">
        <div className="seg">
          <button type="button" className={ws.rightPanelTab === 'headsup' ? 'on' : ''} onClick={() => setRightPanelTab('headsup')} data-testid="tab-headsup">
            <IconSparkle size={14} /> Heads Up
          </button>
          <button type="button" className={ws.rightPanelTab === 'chat' ? 'on' : ''} onClick={() => setRightPanelTab('chat')} data-testid="tab-chat">
            <IconChat size={14} /> Chat
          </button>
        </div>
        <button type="button" className="icon-btn" aria-label="Close panel" onClick={() => toggleRightPanel()}>
          <IconX />
        </button>
      </header>
      {ws.rightPanelTab === 'chat' ? (
        <ChatPanel />
      ) : (
        <div className="rp-body">
          <HeadsUpPanel />
          <button type="button" className="rp-ask" onClick={() => focusChat()}>
            Tell or ask Kept something
          </button>
        </div>
      )}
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
