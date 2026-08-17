import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { TabBar } from './components/TabBar.jsx';
import { TripProvider, useTrip } from './store/TripStore.jsx';
import Today from './views/Today.jsx';
import Itinerary from './views/Itinerary.jsx';
import Lists from './views/Lists.jsx';
import Resort from './views/Resort.jsx';
import Explore from './views/Explore.jsx';
import GolfCart from './views/GolfCart.jsx';
import Spa from './views/Spa.jsx';
import Towels from './views/Towels.jsx';
import ExportView from './views/Export.jsx';
import Settings from './views/Settings.jsx';
import { TRIP } from './data/trip.js';

const VIEWS = {
  today: Today,
  plan: Itinerary,
  lists: Lists,
  resort: Resort,
  explore: Explore,
  golf: GolfCart,
  spa: Spa,
  towels: Towels,
  export: ExportView,
  settings: Settings,
};

// Which bottom tab lights up for the secondary screens.
const TAB_FOR_ROUTE = {
  golf: 'explore',
  spa: 'resort',
  towels: 'resort',
  settings: 'resort',
  export: 'plan',
};

function useHashRoute() {
  const read = () => (window.location.hash.replace(/^#\/?/, '').split('?')[0] || 'today');
  const [route, setRoute] = useState(read);

  useEffect(() => {
    const onHash = () => {
      setRoute(read());
      window.scrollTo({ top: 0 });
    };
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  const navigate = useCallback((next) => {
    window.location.hash = `/${next}`;
  }, []);

  return [VIEWS[route] ? route : 'today', navigate];
}

function SyncPill() {
  const { sync } = useTrip();
  const map = {
    ok: { text: 'Synced', tone: 'bg-sea-500/15 text-sea-700', dot: 'bg-sea-500' },
    saving: { text: 'Saving…', tone: 'bg-dune-400/20 text-dune-600', dot: 'bg-dune-500' },
    connecting: { text: 'Connecting…', tone: 'bg-dune-400/20 text-dune-600', dot: 'bg-dune-500' },
    offline: { text: 'Offline', tone: 'bg-coral-500/15 text-coral-600', dot: 'bg-coral-500' },
    local: { text: 'This device only', tone: 'bg-navy-900/8 text-navy-900/65', dot: 'bg-navy-900/40' },
  };
  const s = map[sync.status] || map.local;
  return (
    <a
      href="#/settings"
      className={`tap inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-bold ${s.tone}`}
    >
      <span className={`h-1.5 w-1.5 rounded-full ${s.dot}`} />
      {s.text}
    </a>
  );
}

function Shell() {
  const [route, navigate] = useHashRoute();
  const View = VIEWS[route];
  const activeTab = TAB_FOR_ROUTE[route] || route;

  const title = useMemo(
    () => ({
      today: 'Today',
      plan: 'Itinerary',
      lists: 'Lists',
      resort: 'Resort',
      explore: 'Explore',
      golf: 'Golf Cart',
      spa: 'Spa',
      towels: 'Pool Towels',
      export: 'Calendar Export',
      settings: 'Settings',
    })[route],
    [route]
  );

  return (
    <div className="mx-auto flex min-h-[100dvh] max-w-lg flex-col">
      <header
        className="sticky top-0 z-30 border-b border-sand-200/80 bg-sand-50/85 backdrop-blur-xl"
        style={{ paddingTop: 'var(--safe-top)' }}
      >
        <div className="flex items-center justify-between gap-3 px-4 py-2.5">
          <div className="min-w-0">
            <p className="truncate text-[11px] font-bold uppercase tracking-[0.16em] text-sea-600">
              {TRIP.shortName}
            </p>
            <h1 className="truncate font-display text-[19px] font-semibold leading-tight text-navy-900">
              {title}
            </h1>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <SyncPill />
            <a
              href="#/settings"
              aria-label="Settings"
              className="tap flex h-9 w-9 items-center justify-center rounded-full bg-white/80 text-[16px] shadow-sm ring-1 ring-sand-200"
            >
              ⚙️
            </a>
          </div>
        </div>
      </header>

      <main className="flex-1 px-4 pb-28 pt-4">
        <View navigate={navigate} />
      </main>

      <TabBar route={activeTab} onNavigate={navigate} />
    </div>
  );
}

export default function App() {
  return (
    <TripProvider>
      <Shell />
    </TripProvider>
  );
}
