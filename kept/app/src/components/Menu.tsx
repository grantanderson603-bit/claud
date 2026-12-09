'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';

export interface MenuItem {
  label: string;
  icon?: ReactNode;
  shortcut?: string;
  onSelect?: () => void;
  disabled?: boolean;
  hint?: string;
  danger?: boolean;
  separator?: boolean;
  testId?: string;
}

/** A small dropdown menu anchored to its trigger. */
export function Menu({
  trigger,
  items,
  label,
  align = 'right',
  className,
  header,
  testId,
}: {
  trigger: ReactNode;
  items: MenuItem[];
  label: string;
  align?: 'left' | 'right';
  className?: string;
  header?: ReactNode;
  testId?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation();
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', esc, true);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', esc, true);
    };
  }, [open]);
  return (
    <div className={`menu-wrap ${className ?? ''}`} ref={ref}>
      <button
        type="button"
        className="icon-btn"
        aria-label={label}
        title={label}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid={testId}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
      >
        {trigger}
      </button>
      {open && (
        <div className={`menu menu-${align}`} role="menu" onClick={(e) => e.stopPropagation()}>
          {header}
          {items.map((it, i) =>
            it.separator ? (
              <div key={i} className="menu-sep" role="separator" />
            ) : (
              <button
                key={i}
                type="button"
                role="menuitem"
                className={`menu-item${it.danger ? ' danger' : ''}`}
                disabled={it.disabled}
                title={it.hint}
                data-testid={it.testId}
                onClick={() => {
                  setOpen(false);
                  it.onSelect?.();
                }}
              >
                <span className="menu-icon">{it.icon}</span>
                <span className="menu-label">
                  {it.label}
                  {it.hint && it.disabled && <span className="menu-hint">{it.hint}</span>}
                </span>
                {it.shortcut && <kbd>{it.shortcut}</kbd>}
              </button>
            ),
          )}
        </div>
      )}
    </div>
  );
}
