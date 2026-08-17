import React, { useEffect } from 'react';

export function Card({ className = '', children, as: Tag = 'div', ...rest }) {
  return (
    <Tag className={`card ${className}`} {...rest}>
      {children}
    </Tag>
  );
}

export function Eyebrow({ children, className = '' }) {
  return <p className={`eyebrow ${className}`}>{children}</p>;
}

export function SectionHeader({ title, subtitle, action, id }) {
  return (
    <div className="mb-3 flex items-end justify-between gap-3" id={id}>
      <div className="min-w-0">
        <h2 className="text-[21px] font-semibold leading-tight text-navy-900">{title}</h2>
        {subtitle && <p className="mt-0.5 text-[13px] leading-snug text-navy-800/65">{subtitle}</p>}
      </div>
      {action}
    </div>
  );
}

const BADGE_TONES = {
  open: 'bg-sea-500/12 text-sea-700 border-sea-500/25',
  soon: 'bg-dune-500/15 text-dune-600 border-dune-500/30',
  closed: 'bg-navy-900/6 text-navy-900/55 border-navy-900/12',
  alert: 'bg-coral-500/12 text-coral-600 border-coral-500/30',
  info: 'bg-navy-700/8 text-navy-700 border-navy-700/18',
  gold: 'bg-dune-400/20 text-dune-600 border-dune-500/30',
};

export function Badge({ tone = 'info', children, className = '' }) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px]
                  font-bold uppercase tracking-wide ${BADGE_TONES[tone] || BADGE_TONES.info} ${className}`}
    >
      {children}
    </span>
  );
}

export function PhoneLink({ number, tel, label, className = '', block = false }) {
  const href = tel === '0' ? 'tel:0' : `tel:${tel || number.replace(/[^\d+]/g, '')}`;
  return (
    <a
      href={href}
      className={
        block
          ? `btn-primary w-full ${className}`
          : `tap inline-flex items-center gap-1.5 font-semibold text-sea-600 underline decoration-sea-500/30 underline-offset-4 ${className}`
      }
    >
      <span aria-hidden>📞</span>
      <span>{label || number}</span>
    </a>
  );
}

export function MapLink({ query, children, className = '' }) {
  const href = `https://maps.apple.com/?q=${encodeURIComponent(query)}`;
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`tap inline-flex items-start gap-1.5 text-left font-medium text-sea-600 underline decoration-sea-500/30 underline-offset-4 ${className}`}
    >
      <span aria-hidden>📍</span>
      <span>{children || query}</span>
    </a>
  );
}

export function ExternalLink({ href, children, className = '' }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={`tap inline-flex items-center gap-1 font-semibold text-sea-600 underline decoration-sea-500/30 underline-offset-4 ${className}`}
    >
      {children}
      <span aria-hidden>↗</span>
    </a>
  );
}

/** Bottom sheet — the only modal pattern in the app. */
export function Sheet({ open, onClose, title, children, footer }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (e) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center" role="dialog" aria-modal="true">
      <button
        aria-label="Close"
        onClick={onClose}
        className="absolute inset-0 bg-navy-900/45 backdrop-blur-[2px]"
      />
      <div
        className="relative flex max-h-[92dvh] w-full max-w-lg flex-col rounded-t-3xl border-t
                   border-sand-200 bg-sand-50 shadow-lift"
        style={{ paddingBottom: 'calc(var(--safe-bottom) + 0.75rem)' }}
      >
        <div className="flex items-center justify-between gap-3 border-b border-sand-200 px-4 py-3">
          <h2 className="text-[19px] font-semibold text-navy-900">{title}</h2>
          <button onClick={onClose} className="tap rounded-full bg-sand-200 px-3 py-1.5 text-[13px] font-bold text-navy-800">
            Done
          </button>
        </div>
        <div className="flex-1 overflow-y-auto px-4 py-4">{children}</div>
        {footer && <div className="border-t border-sand-200 px-4 py-3">{footer}</div>}
      </div>
    </div>
  );
}

export function EmptyState({ icon = '🏖️', title, children }) {
  return (
    <div className="card card-pad text-center">
      <div className="text-3xl" aria-hidden>
        {icon}
      </div>
      <p className="mt-2 font-semibold text-navy-900">{title}</p>
      {children && <p className="mt-1 text-[14px] text-navy-800/65">{children}</p>}
    </div>
  );
}

export function Avatar({ member, size = 'md', muted = false }) {
  const dims = size === 'sm' ? 'h-6 w-6 text-[10px]' : 'h-8 w-8 text-[12px]';
  return (
    <span
      className={`inline-flex ${dims} items-center justify-center rounded-full font-bold text-white ring-2 ring-white`}
      style={{ background: muted ? '#9CA9B0' : member?.color || '#0B3A57' }}
      title={member?.name}
    >
      {member?.initials || '?'}
    </span>
  );
}

/** Horizontal scroller for filter chips — thumb-friendly, no wrapping. */
export function ChipRow({ children }) {
  return (
    <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 pb-1">{children}</div>
  );
}

export function CopyButton({ text, label = 'Copy', className = '' }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      className={`btn-ghost ${className}`}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
        } catch {
          const ta = document.createElement('textarea');
          ta.value = text;
          document.body.appendChild(ta);
          ta.select();
          document.execCommand('copy');
          document.body.removeChild(ta);
        }
        setCopied(true);
        setTimeout(() => setCopied(false), 1800);
      }}
    >
      {copied ? '✓ Copied' : label}
    </button>
  );
}
