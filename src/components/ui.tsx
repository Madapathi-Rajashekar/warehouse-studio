'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';

/** Numeric field that commits on Enter / blur, so typing "1." does not fight the store. */
export function Num({
  value, onChange, step = 0.1, min, max, unit, disabled, dp = 3, placeholder, title,
}: {
  value: number | undefined; onChange: (v: number | undefined) => void; step?: number; min?: number; max?: number; unit?: string; disabled?: boolean; dp?: number; placeholder?: string; title?: string;
}) {
  const fmtv = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '' : String(Math.round(v * 10 ** dp) / 10 ** dp));
  const [txt, setTxt] = useState(fmtv(value));
  useEffect(() => setTxt(fmtv(value)), [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const commit = () => {
    if (txt.trim() === '') return onChange(undefined);
    const v = Number(txt.replace(',', '.'));
    if (!Number.isFinite(v)) return setTxt(fmtv(value));
    const c = Math.min(max ?? Infinity, Math.max(min ?? -Infinity, v));
    if (c !== value) onChange(c);
    setTxt(fmtv(c));
  };
  return (
    <div className="relative" title={title}>
      <input
        className={`inp num ${unit ? (unit.length > 2 ? 'pr-11' : 'pr-7') : ''}`}
        inputMode="decimal"
        value={txt}
        disabled={disabled}
        placeholder={placeholder}
        onChange={(e) => setTxt(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') (e.target as HTMLInputElement).blur();
          if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
            e.preventDefault();
            const v = (Number(txt) || 0) + (e.key === 'ArrowUp' ? step : -step) * (e.shiftKey ? 10 : 1);
            onChange(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, Math.round(v * 1e6) / 1e6)));
          }
        }}
      />
      {unit && <span className="unit">{unit}</span>}
    </div>
  );
}

export function Field({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) {
  return (
    <label className="flex flex-col gap-1 min-w-0">
      <span className="lbl" title={hint}>{label}</span>
      {children}
    </label>
  );
}

export function Txt({ value, onChange, placeholder, area }: { value: string; onChange: (v: string) => void; placeholder?: string; area?: boolean }) {
  const [t, setT] = useState(value);
  useEffect(() => setT(value), [value]);
  return area ? (
    <textarea className="inp py-1" style={{ height: 64 }} value={t} placeholder={placeholder} onChange={(e) => setT(e.target.value)} onBlur={() => t !== value && onChange(t)} />
  ) : (
    <input className="inp" value={t} placeholder={placeholder} onChange={(e) => setT(e.target.value)} onBlur={() => t !== value && onChange(t)} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
  );
}

export function Section({ title, children, right }: { title: string; children: ReactNode; right?: ReactNode }) {
  return (
    <div className="px-4 py-4 border-b" style={{ borderColor: 'var(--line)' }}>
      <div className="flex items-center justify-between mb-2.5">
        <div className="sec">{title}</div>
        {right}
      </div>
      {children}
    </div>
  );
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: 'ok' | 'warn' | 'err' }) {
  const col = tone === 'err' ? 'var(--err)' : tone === 'warn' ? 'var(--warn)' : tone === 'ok' ? 'var(--ok)' : 'var(--ink)';
  return (
    <div className="flex flex-col min-w-0">
      <span className="lbl truncate">{label}</span>
      <span className="num font-semibold text-[15px] truncate" style={{ color: col }}>{value}</span>
      {sub && <span className="text-[12px] text-[var(--ink-2)] truncate">{sub}</span>}
    </div>
  );
}

const FOCUSABLE = 'a[href],button:not([disabled]),input:not([disabled]):not([type="hidden"]),select:not([disabled]),textarea:not([disabled]),[tabindex]:not([tabindex="-1"])';

/** Dialog: keeps keyboard focus inside while open, closes on Escape, and returns focus to where it was. */
export function Modal({ title, children, onClose, wide, plain }: { title: string; children: ReactNode; onClose: () => void; wide?: boolean; plain?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  // Remember what had focus when the dialog first rendered (effects can run twice in development).
  const before = useRef<HTMLElement | null>(typeof document === 'undefined' ? null : (document.activeElement as HTMLElement | null));
  useEffect(() => {
    const el = box.current;
    // Prefer the first field (or an autofocused one); fall back to the dialog itself.
    const first = el?.querySelector<HTMLElement>('[autofocus]') ?? el?.querySelector<HTMLElement>('input,select,textarea') ?? el?.querySelector<HTMLElement>(FOCUSABLE);
    (first ?? el)?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (!el) return;
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); return; }
      if (e.key !== 'Tab') return;
      const list = [...el.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((x) => x.offsetParent !== null);
      if (!list.length) { e.preventDefault(); return; }
      const a = list[0], z = list[list.length - 1];
      if (e.shiftKey && (document.activeElement === a || !el.contains(document.activeElement))) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && (document.activeElement === z || !el.contains(document.activeElement))) { e.preventDefault(); a.focus(); }
    };
    document.addEventListener('keydown', onKey, true);
    return () => {
      document.removeEventListener('keydown', onKey, true);
      const b = before.current;
      if (b && b !== document.body && document.contains(b)) b.focus();
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50 bg-[rgba(27,31,39,.36)] grid place-items-center p-4" onMouseDown={onClose}>
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        tabIndex={-1}
        className="sheet rounded-[var(--r-lg)] w-full flex flex-col max-h-[90vh] outline-none"
        style={{ maxWidth: wide ? 1040 : plain ? 420 : 560 }}
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between pl-6 pr-4 pt-5 pb-4">
          <div id={titleId} className="font-bold text-[20px] tracking-[-0.015em]">{title}</div>
          {!plain && <button className="btn btn-ghost btn-sm" onClick={onClose}>Close</button>}
        </div>
        <div className="overflow-auto scroll-thin">{children}</div>
      </div>
    </div>
  );
}
