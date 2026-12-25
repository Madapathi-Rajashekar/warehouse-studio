'use client';
import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { useStore } from '@/store/project';
import { INPUT_KEYS, inputDef, inputStatus, type InputGroup, type InputKey } from '@/lib/calc/inputs';
import { DISCLAIMER } from '@/config';
import { fmt } from '@/lib/format';
import { Num } from '../ui';

/** Parts shared by the calculation screens: input lists, bars, line charts. */

/** Categorical colours in fixed order, checked for colour-blind separation on white. */
export const HUES = ['#1f66d1', '#e8590c', '#0f9d8a', '#b8860b', '#8a4fd0'] as const;
export const REST = '#aab4c2';

const e2 = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', minimumFractionDigits: 2, maximumFractionDigits: 2 });
export const eur2 = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? 'Not known' : e2.format(v));
/** Large amounts in thousands or millions, as people say them. */
export const eurK = (v: number) => { const a = Math.abs(v), s = v < 0 ? '−' : ''; return a >= 1e6 ? `${s}€${fmt(a / 1e6, a % 1e6 < 1 ? 0 : 2)}m` : a >= 1e4 ? `${s}€${fmt(a / 1e3, 0)}k` : `${s}€${fmt(a, 0)}`; };

export const GROUPS: { id: InputGroup; label: string }[] = [
  { id: 'demand', label: 'Demand' }, { id: 'storage', label: 'Storage' }, { id: 'labour', label: 'Working time' },
  { id: 'times', label: 'Time per task' }, { id: 'docks', label: 'Trucks and doors' }, { id: 'finance', label: 'Costs and income' },
];
const STATUS = { sourced: ['Public source', 'chip-ok'], assumption: ['Assumption', 'chip-warn'], yours: ['Yours', 'chip-own'] } as const;
export function StatusChip({ k }: { k: InputKey }) {
  const v = useStore((s) => s.project.inputs[k]);
  const [t, c] = STATUS[inputStatus(k, v)];
  return <span className={`chip ${c}`}>{t}</span>;
}

/** Number field for one planning input. Percentages are stored as fractions. */
export function InputField({ k }: { k: InputKey }) {
  const v = useStore((s) => s.project.inputs[k]);
  const setInput = useStore((s) => s.setInput);
  const d = inputDef(k), f = d.pct ? 100 : 1;
  return <Num value={v * f} onChange={(x) => setInput(k, x === undefined ? d.value : x / f)} min={(d.min ?? 0) * f} max={d.max === undefined ? undefined : d.max * f} step={d.step ?? 1} unit={d.unit.length <= 4 ? d.unit : undefined} title={d.source} />;
}
export function InputRow({ k }: { k: InputKey }) {
  const d = inputDef(k), id = useId();
  return (
    <div className="grid grid-cols-[minmax(0,1fr)_112px] gap-3 items-center">
      <span id={id} className="text-[13px] leading-snug" title={d.source}>{d.label}{d.unit.length > 4 && <span className="block text-[12px] text-[var(--ink-2)]">{d.unit}</span>}</span>
      <div role="group" aria-labelledby={id}><InputField k={k} /></div>
    </div>
  );
}
/** The inputs that drive a screen, beside its results. */
export function InputsPanel({ groups, keys, onAll, children }: { groups?: InputGroup[]; keys?: InputKey[]; onAll: () => void; children?: ReactNode }) {
  const list = keys ?? INPUT_KEYS.filter((k) => groups!.includes(inputDef(k).group));
  return (
    <aside className="inputs" aria-label="Inputs">
      <h2 className="mb-3">What this uses</h2>
      {children}
      <div className="flex flex-col gap-2.5">{list.map((k) => <InputRow key={k} k={k} />)}</div>
      <button className="btn btn-tonal btn-sm mt-4" onClick={onAll}>All assumptions and sources</button>
    </aside>
  );
}

export function Page({ title, lead, children, inputs, actions }: { title: string; lead: ReactNode; children: ReactNode; inputs?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="page">
      <div className={inputs ? 'with-inputs' : ''}>
        <div className="min-w-0">
          <header className="flex flex-wrap items-end justify-between gap-4"><div><h1>{title}</h1><p className="lead">{lead}</p></div>{actions}</header>
          {children}
          <p className="mt-10 pt-4 border-t text-[12.5px] text-[var(--ink-2)]" style={{ borderColor: 'var(--line)' }}>{DISCLAIMER}</p>
        </div>
        {inputs}
      </div>
    </div>
  );
}
export const Block = ({ title, note, children }: { title: string; note?: ReactNode; children: ReactNode }) => (
  <section className="blk"><h2>{title}</h2>{note && <p className="note">{note}</p>}<div className="mt-4">{children}</div></section>
);

export interface Bar { key: string; label: string; value: number; text: string; color?: string; tip?: string; tone?: 'err' }
/** Horizontal bars with the value written at the end; an optional line marks a target. */
export function Bars({ rows, mark, max, labelWidth = 180, valueWidth = 96 }: { rows: Bar[]; mark?: number; max?: number; labelWidth?: number; valueWidth?: number }) {
  const top = max ?? Math.max(mark ?? 0, ...rows.map((r) => r.value), 1e-9);
  return (
    <div className="flex flex-col">
      {rows.map((r) => (
        <div key={r.key} className="hoverable row py-[7px] px-2 -mx-2" style={{ gridTemplateColumns: `minmax(84px, min(${labelWidth}px, 36%)) minmax(40px, 1fr) minmax(max-content, min(${valueWidth}px, 26%))` }} tabIndex={r.tip ? 0 : undefined}>
          <span className="text-[13.5px] leading-tight">{r.label}</span>
          <span className="track"><i style={{ width: `${Math.min(100, Math.max(0, (r.value / top) * 100))}%`, background: r.color ?? HUES[0] }} />{mark !== undefined && <span className="mark" style={{ left: `${(mark / top) * 100}%` }} />}</span>
          <span className="num text-right font-semibold" style={r.tone ? { color: 'var(--err)' } : undefined}>{r.text}</span>
          {r.tip && <span className="tip" role="tooltip">{r.tip}</span>}
        </div>
      ))}
    </div>
  );
}

export interface Series { name: string; color: string; y: number[] }
const nice = (v: number) => { const p = 10 ** Math.floor(Math.log10(v || 1)); const m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 2.5 ? 2.5 : m <= 5 ? 5 : 10) * p; };

/** Lines over a shared x, with a crosshair that reads out every series. */
export function LineChart({ x, series, fx, fy, xLabel, yLabel, height = 280, marker, xStep }: { x: number[]; series: Series[]; fx: (v: number) => string; fy: (v: number) => string; xLabel: string; yLabel: string; height?: number; marker?: { x: number; label: string }; xStep?: number }) {
  const box = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(640);
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => {
    const o = new ResizeObserver(([e]) => setW(Math.max(260, e.contentRect.width)));
    if (box.current) o.observe(box.current);
    return () => o.disconnect();
  }, []);
  const M = { l: 58, r: 16, t: 14, b: 42 };
  const step = nice(Math.max(1e-9, ...series.flatMap((s) => s.y)) / 4), top = step * Math.max(1, Math.ceil(Math.max(1e-9, ...series.flatMap((s) => s.y)) / step - 1e-9));
  const x0 = x[0], x1 = x[x.length - 1] || 1;
  const px = (v: number) => M.l + ((v - x0) / (x1 - x0 || 1)) * (w - M.l - M.r), py = (v: number) => height - M.b - (v / top) * (height - M.t - M.b);
  const ticks = Array.from({ length: Math.round(top / step) + 1 }, (_, k) => k * step);
  const xs0 = xStep ?? nice((x1 - x0) / 6), every = w < 460 ? xs0 * 2 : xs0;
  const xs = Array.from({ length: Math.floor((x1 - x0) / every + 1e-9) + 1 }, (_, k) => x0 + k * every);
  const pick = (clientX: number) => {
    const r = box.current!.getBoundingClientRect(), v = x0 + ((clientX - r.left - M.l) / (w - M.l - M.r)) * (x1 - x0);
    setAt(x.reduce((b, q, k) => (Math.abs(q - v) < Math.abs(x[b] - v) ? k : b), 0));
  };
  const key = (e: React.KeyboardEvent) => { if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); setAt((a) => Math.min(x.length - 1, Math.max(0, (a ?? 0) + (e.key === 'ArrowRight' ? 1 : -1)))); } };
  return (
    <div>
      {series.length > 1 && <div className="flex flex-wrap gap-x-5 gap-y-1 mb-2">{series.map((s) => <span key={s.name} className="inline-flex items-center gap-2 text-[13px]"><i className="w-4 h-[3px] rounded" style={{ background: s.color }} />{s.name}</span>)}</div>}
      <div ref={box} className="relative outline-offset-4" tabIndex={0} role="img" aria-label={`${yLabel} by ${xLabel.toLowerCase()}. Use the arrow keys to read values.`} onKeyDown={key} onBlur={() => setAt(null)} onPointerMove={(e) => pick(e.clientX)} onPointerLeave={() => setAt(null)}>
        <svg width={w} height={height} aria-hidden style={{ display: 'block' }}>
          {ticks.map((t) => <g key={t}><line x1={M.l} x2={w - M.r} y1={py(t)} y2={py(t)} stroke={t ? 'var(--line)' : 'var(--line-strong)'} /><text x={M.l - 8} y={py(t) + 4} textAnchor="end" fontSize="12" fill="var(--ink-2)" className="num">{fy(t)}</text></g>)}
          {xs.map((v, k) => <text key={k} x={px(v)} y={height - M.b + 18} textAnchor={k ? (px(v) > w - M.r - 14 ? 'end' : 'middle') : 'start'} fontSize="12" fill="var(--ink-2)" className="num">{fx(v)}</text>)}
          <text x={(M.l + w - M.r) / 2} y={height - 4} textAnchor="middle" fontSize="12" fill="var(--ink-2)">{xLabel}</text>
          {marker && marker.x >= x0 && marker.x <= x1 && <g><line x1={px(marker.x)} x2={px(marker.x)} y1={M.t} y2={height - M.b} stroke="var(--ink)" strokeDasharray="4 4" /><text x={px(marker.x) + (px(marker.x) > w * 0.7 ? -8 : 8)} y={M.t + 12} textAnchor={px(marker.x) > w * 0.7 ? 'end' : 'start'} fontSize="12.5" fontWeight="600" fill="var(--ink)">{marker.label}</text></g>}
          {series.map((s) => <polyline key={s.name} fill="none" stroke={s.color} strokeWidth="2" strokeLinejoin="round" points={s.y.map((v, k) => `${px(x[k])},${py(v)}`).join(' ')} />)}
          {at !== null && <g><line x1={px(x[at])} x2={px(x[at])} y1={M.t} y2={height - M.b} stroke="var(--ink-3)" />{series.map((s) => <circle key={s.name} cx={px(x[at])} cy={py(s.y[at])} r="4.5" fill={s.color} stroke="#fff" strokeWidth="2" />)}</g>}
        </svg>
        {at !== null && (
          <div className="absolute z-10 top-2 pointer-events-none rounded-[var(--r-xs)] px-3 py-2 text-[12.5px] text-white whitespace-nowrap" style={{ background: 'var(--ink)', ...(px(x[at]) > w / 2 ? { right: w - px(x[at]) + 12 } : { left: px(x[at]) + 12 }) }}>
            <div className="font-semibold mb-0.5">{fx(x[at])}</div>
            {series.map((s) => <div key={s.name} className="flex items-center gap-2"><i className="w-2.5 h-2.5 rounded-[3px]" style={{ background: s.color, outline: '1px solid rgba(255,255,255,.5)' }} />{s.name}<b className="num ml-auto pl-3">{fy(s.y[at])}</b></div>)}
          </div>
        )}
      </div>
      <span className="sr-only">{yLabel}</span>
    </div>
  );
}
