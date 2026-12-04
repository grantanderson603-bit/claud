'use client';
import { useState } from 'react';
import { useLive, useRuntime } from '@/lib/runtime';
import { createNote, exportAll, open, togglePin } from '@/lib/actions';
import { openDialog, setMobileSidebar } from '@/state/ui';
import { activeView, openView, setPinnedCollapsed, useWorkspace, type View } from '@/state/workspace';
import { modLabel } from '@/lib/shortcuts';
import type { PinnedItem } from '@/lib/repo/NotesRepository';
import { SyncStatusLine } from './SyncStatus';
import {
  IconChevronDown, IconChevronRight, IconCollections, IconDownload, IconFile, IconHome, IconKeyboard, IconNewNote, IconPin, IconSearch, IconSettings,
  IconTemplate, IconTrash, IconUpload,
} from './Icons';
import { Menu } from './Menu';

function go(view: View, e?: React.MouseEvent) {
  open(view, e);
  setMobileSidebar(false);
}

export function Sidebar() {
  const rt = useRuntime();
  const ws = useWorkspace();
  const pinned = useLive((r) => r.listPinned(), [], [] as PinnedItem[]);
  const recent = useLive(
    async (r) => (await r.listNotes({ ids: ws.recentNoteIds })).filter((n) => !n.trashed_at).slice(0, 8),
    [ws.recentNoteIds.join()],
    [],
  );
  const [drag, setDrag] = useState<number | null>(null);
  const [over, setOver] = useState<number | null>(null);
  const current = activeView(ws);
  const isActive = (v: View) =>
    current.kind === v.kind && (!('id' in v) || ('id' in current && (current as { id: string }).id === (v as { id: string }).id));

  const initial = (rt.userEmail ?? 'K').slice(0, 1).toUpperCase();

  const drop = async (to: number) => {
    if (drag === null || drag === to) return;
    const order = [...pinned];
    const [moved] = order.splice(drag, 1);
    order.splice(to, 0, moved);
    setDrag(null);
    setOver(null);
    await rt.repo.reorderPinned(order.map((p) => ({ kind: p.kind, id: p.id })));
  };

  return (
    <nav className="sidebar" aria-label="Sidebar" data-testid="sidebar">
      <div className="sidebar-top">
        <Menu
          label="Profile menu"
          align="left"
          className="profile-menu"
          testId="profile-menu"
          trigger={
            <span className="profile-trigger">
              <span className="avatar">{initial}</span>
              <span className="profile-name">{rt.mode === 'cloud' ? rt.userEmail : 'Kept'}</span>
              <IconChevronDown size={14} />
            </span>
          }
          header={
            <div className="menu-header">
              <div className="brand-line">
                <span className="brand-mark" aria-hidden="true" /> Kept
              </div>
              <SyncStatusLine />
            </div>
          }
          items={[
            { label: 'Templates', icon: <IconTemplate />, onSelect: () => go({ kind: 'templates' }), testId: 'menu-templates' },
            { label: 'Imports', icon: <IconUpload />, onSelect: () => go({ kind: 'imports' }), testId: 'menu-imports' },
            { label: 'Export (ZIP)', icon: <IconDownload />, onSelect: () => void exportAll() },
            { label: 'Trash', icon: <IconTrash />, onSelect: () => go({ kind: 'trash' }), testId: 'menu-trash-page' },
            { separator: true, label: '' },
            { label: 'Settings', icon: <IconSettings />, shortcut: `${modLabel()},`, onSelect: () => go({ kind: 'settings' }) },
            { label: 'Keyboard shortcuts', icon: <IconKeyboard />, shortcut: `${modLabel()}/`, onSelect: () => openDialog({ kind: 'shortcuts' }) },
            { separator: true, label: '' },
            rt.mode === 'cloud'
              ? { label: 'Sign out', onSelect: () => void rt.signOut() }
              : { label: 'Set up sync…', onSelect: () => rt.leaveLocalMode() },
          ]}
        />
        <button type="button" className="icon-btn" aria-label="New note" title={`New note (${modLabel() === '⌘' ? '⌃N' : 'Alt+N'})`} onClick={() => void createNote()}>
          <IconNewNote />
        </button>
      </div>

      <button type="button" className="create-note" onClick={() => void createNote()} data-testid="create-note">
        <IconNewNote /> Create Note
      </button>

      <button type="button" className="search-trigger" onClick={() => openDialog({ kind: 'search' })} data-testid="open-search">
        <IconSearch /> <span>Search</span>
        <kbd>{modLabel()}K</kbd>
      </button>

      <div className="nav-group">
        <button type="button" className={`nav-item${isActive({ kind: 'home' }) ? ' active' : ''}`} onClick={(e) => go({ kind: 'home' }, e)}>
          <IconHome /> Home
        </button>
        <button type="button" className={`nav-item${isActive({ kind: 'collections' }) ? ' active' : ''}`} onClick={(e) => go({ kind: 'collections' }, e)} data-testid="nav-collections">
          <IconCollections /> Collections
        </button>
      </div>

      <div className="nav-section">
        <button type="button" className="nav-section-head" aria-expanded={!ws.pinnedCollapsed} onClick={() => setPinnedCollapsed(!ws.pinnedCollapsed)}>
          {ws.pinnedCollapsed ? <IconChevronRight size={13} /> : <IconChevronDown size={13} />} Pinned
        </button>
        {!ws.pinnedCollapsed && (
          <ul className="nav-list" data-testid="pinned-list">
            {pinned.length === 0 && <li className="muted small pad-x">Pin notes and collections for quick access.</li>}
            {pinned.map((p, i) => (
              <li
                key={`${p.kind}:${p.id}`}
                draggable
                onDragStart={(e) => {
                  setDrag(i);
                  e.dataTransfer.effectAllowed = 'move';
                  e.dataTransfer.setData('text/plain', p.id);
                }}
                onDragOver={(e) => {
                  e.preventDefault();
                  setOver(i);
                }}
                onDragEnd={() => {
                  setDrag(null);
                  setOver(null);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  void drop(i);
                }}
                className={`${over === i && drag !== null && drag !== i ? 'drop-target' : ''}`}
                data-testid="pinned-item"
              >
                <button
                  type="button"
                  className={`nav-item${isActive(p.kind === 'note' ? { kind: 'note', id: p.id } : { kind: 'collection', id: p.id }) ? ' active' : ''}`}
                  onClick={(e) => go(p.kind === 'note' ? { kind: 'note', id: p.id } : { kind: 'collection', id: p.id }, e)}
                >
                  {p.kind === 'note' ? <IconFile /> : <IconCollections />}
                  <span className="ellipsis">{p.title}</span>
                  {i < 9 && <span className="nav-num">{i + 1}</span>}
                </button>
                <button type="button" className="hover-btn on" aria-label={`Unpin ${p.title}`} title="Unpin" onClick={() => void togglePin(p.kind, p.id)}>
                  <IconPin size={13} />
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {recent.length > 0 && (
        <div className="nav-section">
          <div className="nav-section-head static">Recent</div>
          <ul className="nav-list">
            {recent.map((n) => (
              <li key={n.id}>
                <button type="button" className={`nav-item${isActive({ kind: 'note', id: n.id }) ? ' active' : ''}`} onClick={(e) => go({ kind: 'note', id: n.id }, e)}>
                  <IconFile /> <span className="ellipsis">{n.title || 'Untitled'}</span>
                </button>
                {!n.pinned_at && (
                  <button type="button" className="hover-btn" aria-label={`Pin ${n.title || 'Untitled'}`} title="Pin" onClick={() => void togglePin('note', n.id)}>
                    <IconPin size={13} />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className="sidebar-foot">
        <button type="button" className="nav-item small" onClick={(e) => go({ kind: 'trash' }, e)}>
          <IconTrash /> Trash
        </button>
        <button type="button" className="nav-item small" onClick={() => openView({ kind: 'settings' })}>
          <IconSettings /> Settings
        </button>
      </div>
    </nav>
  );
}
