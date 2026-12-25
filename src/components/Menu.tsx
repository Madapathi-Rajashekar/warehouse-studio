'use client';
import { useState, type ReactNode } from 'react';

export const MenuSep = ({ label }: { label?: string }) => (label ? <div className="px-4 pt-3 pb-1 text-[12px] font-semibold text-[var(--ink-2)]" role="presentation">{label}</div> : <div className="border-t my-1.5" style={{ borderColor: 'var(--line)' }} role="separator" />);

/** Menu button: moves focus into the list, arrow keys move between items, Escape closes and returns focus. */
export function Menu({ button, children, right, className = 'btn', label }: { button: ReactNode; children: ReactNode; right?: boolean; className?: string; label?: string }) {
  const [open, setOpen] = useState(false);
  const items = (el: HTMLElement | null) => (el ? [...el.querySelectorAll<HTMLElement>('[role="menuitem"]')].filter((x) => x.getClientRects().length) : []);
  return (
    <div className="relative min-w-0">
      <button className={className} onClick={() => setOpen(!open)} aria-haspopup="menu" aria-expanded={open} aria-label={label}>{button}</button>
      {open && (
        <>
          <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
          <div
            role="menu"
            className="fixed z-50 sheet menu min-w-[260px] max-w-[340px] max-h-[74vh] overflow-auto scroll-thin"
            ref={(el) => {
              if (!el || el.dataset.placed) return;
              el.dataset.placed = '1';
              const r = el.parentElement!.getBoundingClientRect();
              el.style.left = `${Math.max(8, right ? r.right - el.offsetWidth : Math.min(r.left, window.innerWidth - el.offsetWidth - 8))}px`;
              el.style.top = `${r.bottom + 6}px`;
              items(el)[0]?.focus();
            }}
            onClick={(e) => (e.target as HTMLElement).closest('[role="menuitem"]') && setOpen(false)}
            onKeyDown={(e) => {
              const list = items(e.currentTarget), i = list.indexOf(document.activeElement as HTMLElement);
              const go = (k: number) => { e.preventDefault(); list[(k + list.length) % list.length]?.focus(); };
              if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); (e.currentTarget.parentElement?.querySelector('[aria-haspopup]') as HTMLElement | null)?.focus(); }
              else if (e.key === 'ArrowDown') go(i + 1);
              else if (e.key === 'ArrowUp') go(i - 1);
              else if (e.key === 'Home') go(0);
              else if (e.key === 'End') go(-1);
              else if (e.key === 'Tab') setOpen(false);
            }}
          >
            {children}
          </div>
        </>
      )}
    </div>
  );
}
export const MenuItem = ({ children, onClick, danger }: { children: ReactNode; onClick: () => void; danger?: boolean }) => (
  <button role="menuitem" tabIndex={-1} className="menu-item" data-danger={danger || undefined} onClick={onClick}>{children}</button>
);
