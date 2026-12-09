'use client';
import { useState } from 'react';
import { useLive } from '@/lib/runtime';
import { setMobileSidebar } from '@/state/ui';
import {
  activateTab, closeAllInPane, closeTab, moveTab, openInOtherPane, setActivePane, useWorkspace, type Pane as PaneT, type Tab, type View,
} from '@/state/workspace';
import { NoteView } from './NoteView';
import {
  CollectionView, CollectionsView, HomeView, ImportedView, ImportsView, SearchView, SettingsView, TemplateView, TemplatesView, TrashView,
} from './views';
import { IconCollections, IconFile, IconHome, IconMenu, IconSearch, IconSettings, IconSplit, IconTemplate, IconTrash, IconUpload, IconX } from './Icons';

function TabLabel({ view }: { view: View }) {
  const title = useLive(
    async (r) => {
      if (view.kind === 'note') return (await r.getNote(view.id))?.title || 'Untitled';
      if (view.kind === 'collection') return (await r.getCollection(view.id))?.name ?? 'Collection';
      if (view.kind === 'template') return (await r.getTemplate(view.id))?.name ?? 'Template';
      return null;
    },
    [view.kind, 'id' in view ? view.id : ''],
    null as string | null,
  );
  const fixed: Record<string, [string, React.ReactNode]> = {
    home: ['Home', <IconHome key="i" size={14} />],
    collections: ['Collections', <IconCollections key="i" size={14} />],
    trash: ['Trash', <IconTrash key="i" size={14} />],
    templates: ['Templates', <IconTemplate key="i" size={14} />],
    imports: ['Imports', <IconUpload key="i" size={14} />],
    settings: ['Settings', <IconSettings key="i" size={14} />],
  };
  if (fixed[view.kind]) {
    const [label, icon] = fixed[view.kind];
    return (
      <>
        {icon}
        <span className="tab-text">{label}</span>
      </>
    );
  }
  const icon =
    view.kind === 'note' ? <IconFile size={14} /> : view.kind === 'collection' ? <IconCollections size={14} /> : view.kind === 'search' ? <IconSearch size={14} /> : <IconTemplate size={14} />;
  const text = view.kind === 'search' ? `“${view.q}”` : view.kind === 'imported' ? view.label : title ?? '…';
  return (
    <>
      {icon}
      <span className="tab-text">{text}</span>
    </>
  );
}

function ViewBody({ tab }: { tab: Tab }) {
  const v = tab.view;
  switch (v.kind) {
    case 'home':
      return <HomeView tabId={tab.id} />;
    case 'note':
      return <NoteView key={v.id} id={v.id} tabId={tab.id} />;
    case 'collections':
      return <CollectionsView />;
    case 'collection':
      return <CollectionView key={v.id} id={v.id} tabId={tab.id} />;
    case 'search':
      return <SearchView key={v.q} q={v.q} filters={v.filters} tabId={tab.id} />;
    case 'trash':
      return <TrashView tabId={tab.id} />;
    case 'templates':
      return <TemplatesView />;
    case 'template':
      return <TemplateView key={v.id} id={v.id} />;
    case 'imports':
      return <ImportsView />;
    case 'imported':
      return <ImportedView noteIds={v.noteIds} label={v.label} tabId={tab.id} />;
    case 'settings':
      return <SettingsView />;
  }
}

const DRAG_TYPE = 'application/x-kept-tab';

export function Pane({ pane, index }: { pane: PaneT; index: number }) {
  const ws = useWorkspace();
  const active = ws.activePane === index;
  const split = ws.panes.length > 1;
  const [dropAt, setDropAt] = useState<number | null>(null);
  const activeTab = pane.tabs.find((t) => t.id === pane.activeTabId) ?? pane.tabs[0];

  const onDrop = (e: React.DragEvent, at: number) => {
    const raw = e.dataTransfer.getData(DRAG_TYPE);
    setDropAt(null);
    if (!raw) return;
    e.preventDefault();
    const { from, id } = JSON.parse(raw) as { from: number; id: string };
    moveTab(from, id, index, at);
  };

  return (
    <section
      className={`pane${active && split ? ' active' : ''}`}
      data-testid={`pane-${index}`}
      aria-label={index === 0 ? 'Main pane' : 'Second pane'}
      onMouseDownCapture={() => setActivePane(index)}
      onFocusCapture={() => setActivePane(index)}
    >
      <div
        className="tabbar"
        role="tablist"
        onDragOver={(e) => {
          if ([...e.dataTransfer.types].includes(DRAG_TYPE)) {
            e.preventDefault();
            setDropAt(pane.tabs.length);
          }
        }}
        onDragLeave={() => setDropAt(null)}
        onDrop={(e) => onDrop(e, pane.tabs.length)}
      >
        {index === 0 && (
          <button type="button" className="icon-btn mobile-only" aria-label="Open sidebar" onClick={() => setMobileSidebar(true)}>
            <IconMenu />
          </button>
        )}
        <div className="tabs">
          {pane.tabs.map((t, i) => {
            const isHomeMain = index === 0 && t.view.kind === 'home';
            return (
              <div
                key={t.id}
                role="tab"
                aria-selected={t.id === activeTab.id}
                data-testid="tab"
                data-kind={t.view.kind}
                className={`tab${t.id === activeTab.id ? ' active' : ''}${dropAt === i ? ' drop-before' : ''}`}
                draggable={!isHomeMain}
                onDragStart={(e) => {
                  e.dataTransfer.setData(DRAG_TYPE, JSON.stringify({ from: index, id: t.id }));
                  e.dataTransfer.effectAllowed = 'move';
                }}
                onDragOver={(e) => {
                  if ([...e.dataTransfer.types].includes(DRAG_TYPE)) {
                    e.preventDefault();
                    e.stopPropagation();
                    setDropAt(i);
                  }
                }}
                onDrop={(e) => {
                  e.stopPropagation();
                  onDrop(e, i);
                }}
                onClick={(e) => {
                  if ((e.metaKey || e.ctrlKey) && !isHomeMain) openInOtherPane(t.view);
                  else activateTab(index, t.id);
                }}
                onAuxClick={(e) => e.button === 1 && closeTab(index, t.id)}
              >
                <TabLabel view={t.view} />
                {!split && !isHomeMain && (
                  <button
                    type="button"
                    className="tab-btn split-btn"
                    aria-label="Open in split view"
                    title="Open in split view"
                    onClick={(e) => {
                      e.stopPropagation();
                      openInOtherPane(t.view);
                    }}
                  >
                    <IconSplit size={12} />
                  </button>
                )}
                {!isHomeMain && (
                  <button
                    type="button"
                    className="tab-btn"
                    aria-label="Close tab"
                    onClick={(e) => {
                      e.stopPropagation();
                      closeTab(index, t.id);
                    }}
                  >
                    <IconX size={12} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
        <button type="button" className="icon-btn close-all" aria-label={index === 0 ? 'Close all tabs' : 'Close pane'} title={index === 0 ? 'Close all tabs' : 'Close pane'} onClick={() => closeAllInPane(index)}>
          <IconX />
        </button>
      </div>
      <div className="pane-body">
        <ViewBody key={activeTab.id} tab={activeTab} />
      </div>
    </section>
  );
}
