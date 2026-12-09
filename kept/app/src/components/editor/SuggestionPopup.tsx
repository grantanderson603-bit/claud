'use client';
import { useEffect, useRef } from 'react';
import { chooseSuggestion, hoverSuggestion, useSuggest } from './suggest';

export function SuggestionPopup() {
  const s = useSuggest();
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    listRef.current?.querySelector('.suggest-item.active')?.scrollIntoView({ block: 'nearest' });
  }, [s.index]);

  if (!s.open || !s.rect || !s.items.length) return null;
  const top = Math.min(s.rect.bottom + 6, window.innerHeight - 280);
  const left = Math.min(s.rect.left, window.innerWidth - 300);
  const title = s.kind === '@' ? 'Link a note' : s.kind === '#' ? 'Add to collection' : 'Insert';

  return (
    <div
      className="suggest-popup"
      style={{ top, left }}
      role="listbox"
      aria-label={title}
      data-testid={`suggest-${s.kind === '@' ? 'mention' : s.kind === '#' ? 'collection' : 'slash'}`}
      ref={listRef}
      onMouseDown={(e) => e.preventDefault()}
    >
      {s.items.map((item, i) => {
        const showGroup = item.group && item.group !== s.items[i - 1]?.group;
        return (
          <div key={item.id + i}>
            {showGroup && <div className="suggest-group">{item.group}</div>}
            <button
              type="button"
              role="option"
              aria-selected={i === s.index}
              className={`suggest-item${i === s.index ? ' active' : ''}`}
              onMouseEnter={() => hoverSuggestion(i)}
              onClick={() => chooseSuggestion(i)}
            >
              <span className="suggest-icon">{item.icon}</span>
              <span className="suggest-label">{item.label}</span>
              {item.hint && <span className="suggest-hint">{item.hint}</span>}
            </button>
          </div>
        );
      })}
    </div>
  );
}
