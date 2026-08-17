import React from 'react';

const TABS = [
  { id: 'today', label: 'Today', icon: SunIcon },
  { id: 'plan', label: 'Plan', icon: CalendarIcon },
  { id: 'lists', label: 'Lists', icon: CheckIcon },
  { id: 'resort', label: 'Resort', icon: PalmIcon },
  { id: 'explore', label: 'Explore', icon: CompassIcon },
];

export function TabBar({ route, onNavigate }) {
  return (
    <nav
      className="fixed inset-x-0 bottom-0 z-40 border-t border-sand-200 bg-sand-50/92 backdrop-blur-xl"
      style={{ paddingBottom: 'var(--safe-bottom)' }}
      aria-label="Primary"
    >
      <ul className="mx-auto flex max-w-lg">
        {TABS.map((tab) => {
          const active = route === tab.id;
          const Icon = tab.icon;
          return (
            <li key={tab.id} className="flex-1">
              <button
                onClick={() => onNavigate(tab.id)}
                aria-current={active ? 'page' : undefined}
                className="tap flex w-full flex-col items-center gap-1 py-2.5"
              >
                <Icon active={active} />
                <span
                  className={`text-[11px] font-semibold tracking-tight ${
                    active ? 'text-sea-700' : 'text-navy-900/50'
                  }`}
                >
                  {tab.label}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

const base = (active) => ({
  width: 24,
  height: 24,
  fill: 'none',
  stroke: active ? '#0A616A' : 'rgba(5,27,41,0.5)',
  strokeWidth: active ? 2.2 : 1.8,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
});

function SunIcon({ active }) {
  return (
    <svg viewBox="0 0 24 24" {...base(active)} aria-hidden>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
    </svg>
  );
}

function CalendarIcon({ active }) {
  return (
    <svg viewBox="0 0 24 24" {...base(active)} aria-hidden>
      <rect x="3" y="5" width="18" height="16" rx="3" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </svg>
  );
}

function CheckIcon({ active }) {
  return (
    <svg viewBox="0 0 24 24" {...base(active)} aria-hidden>
      <path d="M4 7l2 2 3.5-3.5M4 17l2 2 3.5-3.5M13 8h7M13 18h7" />
    </svg>
  );
}

function PalmIcon({ active }) {
  return (
    <svg viewBox="0 0 24 24" {...base(active)} aria-hidden>
      <path d="M12 21c0-6 .5-10 2-13" />
      <path d="M14 8c-3-2.5-7-1.5-9 1.5M14 8c3.5-1.5 6.5.5 7.5 3M14 8c-1-3.5 1-6 4-6.5M14 8c-2.5-1-5.5 0-7 2.5" />
    </svg>
  );
}

function CompassIcon({ active }) {
  return (
    <svg viewBox="0 0 24 24" {...base(active)} aria-hidden>
      <circle cx="12" cy="12" r="9" />
      <path d="M15.5 8.5l-2 5-5 2 2-5z" />
    </svg>
  );
}
