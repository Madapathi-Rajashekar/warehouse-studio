'use client';
import { useMemo, useState } from 'react';
import { useDerived } from '@/store/derived';
import { useStore } from '@/store/project';
import { computePlan, type PlanResult } from '@/lib/calc/engine';
import { INPUT_KEYS, inputDef, type InputKey, type PlanInputs } from '@/lib/calc/inputs';
import { uid } from '@/lib/model/factory';
import { fmt, pct } from '@/lib/format';
import { Field, Num } from '../ui';
import { Menu, MenuItem } from '../Menu';
import Icon from '../Icon';
import { askText, toast } from '../Dialogs';
import { Bars, Block, eur2, eurK, GROUPS, HUES, Page, REST } from './kit';

const ROWS: { l: string; f: (r: PlanResult) => string; v?: (r: PlanResult) => number; best?: 'low' | 'high' }[] = [
  { l: 'Orders per day', f: (r) => fmt(r.day.orders, 0) },
  { l: 'Pallet positions', f: (r) => fmt(r.storage.positions, 0) },
  { l: 'Positions spare on a peak day', f: (r) => fmt(r.storage.gap, 0), v: (r) => r.storage.gap, best: 'high' },
  { l: 'Full on a peak day', f: (r) => pct(r.storage.peakUse, 0) },
  { l: 'Dock doors', f: (r) => `${r.docks.have} drawn, ${r.docks.need} needed` },
  { l: 'Staff', f: (r) => fmt(r.totalFte, 1), v: (r) => r.totalFte, best: 'low' },
  { l: 'Most orders a day the building can carry', f: (r) => fmt(r.maxOrdersPerDay, 0), v: (r) => r.maxOrdersPerDay, best: 'high' },
  { l: 'First thing to run out', f: (r) => r.bottleneck?.name ?? 'Not known' },
  { l: 'Investment', f: (r) => eurK(r.finance.investment), v: (r) => r.finance.investment, best: 'low' },
  { l: 'Cost per year', f: (r) => eurK(r.finance.total), v: (r) => r.finance.total, best: 'low' },
  { l: 'Cost per order', f: (r) => eur2(r.finance.perOrder), v: (r) => r.finance.perOrder, best: 'low' },
  { l: 'Cost per m²', f: (r) => `€${fmt(r.finance.perM2, 0)}` },
  { l: 'Break-even, orders per day', f: (r) => (r.finance.breakEvenPerDay ? fmt(r.finance.breakEvenPerDay, 0) : 'None'), v: (r) => r.finance.breakEvenPerDay ?? Infinity, best: 'low' },
  { l: 'Result per year', f: (r) => eurK(r.finance.result), v: (r) => r.finance.result, best: 'high' },
];

export default function CompareScreen() {
  const { plan, facts } = useDerived();
  const p = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const cols = useMemo(() => [{ id: '', name: 'Current plan', r: plan, inputs: p.inputs }, ...p.scenarios.map((s) => ({ id: s.id, name: s.name, r: computePlan(s.inputs, s.facts), inputs: s.inputs }))], [plan, p.scenarios, p.inputs]);
  const add = (name: string, inputs: PlanInputs) => commit('add scenario', (d) => void d.scenarios.push({ id: uid('scn'), name, savedAt: new Date().toISOString(), inputs: { ...inputs }, facts: structuredClone(facts) }));
  const save = async () => { const n = await askText('Save the current plan as a scenario', `Scenario ${p.scenarios.length + 1}`, 'Save scenario'); if (n) add(n, p.inputs); };
  const cheapest = cols.length > 1 ? cols.reduce((a, b) => (b.r.finance.perOrder < a.r.finance.perOrder ? b : a)) : null;
  // Only inputs that differ somewhere are worth a row.
  const diff = INPUT_KEYS.filter((k) => cols.some((c) => Math.abs(c.inputs[k] - cols[0].inputs[k]) > 1e-9));
  const show = (k: InputKey, v: number) => { const d = inputDef(k), x = d.pct ? v * 100 : v; return `${fmt(x, Math.abs(x % 1) > 1e-6 ? 2 : 0)}${d.pct ? '%' : ''}`; };
  return (
    <Page title={cheapest ? (cheapest.id ? `“${cheapest.name}” costs least per order` : 'The current plan costs least per order') : 'Compare ways to run the warehouse'}
      lead="A scenario keeps today’s drawing measurements and assumptions, so you can change the plan and still compare with it." actions={<button className="btn btn-accent" onClick={save}>Save current plan</button>}>
      <WhatIf onAdd={add} />
      {cols.length > 1 && (
        <Block title="Cost per order">
          <Bars labelWidth={220} rows={cols.map((c) => ({ key: c.id || 'now', label: c.name, value: c.r.finance.perOrder, text: eur2(c.r.finance.perOrder), color: c.id ? HUES[0] : REST, tip: `${fmt(c.r.day.orders, 0)} orders a day, ${fmt(c.r.totalFte, 0)} staff` }))} />
        </Block>
      )}
      <Block title="Side by side" note={cols.length > 1 ? 'Bold marks the best figure in a row.' : 'Save the current plan or try a what-if to add a column.'}>
        <div className="overflow-x-auto scroll-thin"><table className="grid-t">
          <thead><tr><th style={{ minWidth: 190 }} />{cols.map((c) => (
            <th key={c.id} className="r !text-[13.5px] !font-semibold !text-[var(--ink)]" style={{ minWidth: 140 }}>
              {!c.id ? c.name : (
                <span className="inline-flex justify-end"><Menu right className="btn btn-ghost btn-sm max-w-[180px]" button={<><span className="truncate">{c.name}</span><Icon name="down" size={14} /></>}>
                  <MenuItem onClick={() => { commit('use scenario inputs', (d) => void (d.inputs = { ...c.inputs })); toast(`The current plan now uses the assumptions of “${c.name}”. Undo brings yours back.`); }}>Use its assumptions</MenuItem>
                  <MenuItem onClick={async () => { const n = await askText('Rename scenario', c.name, 'Rename'); if (n) commit('rename scenario', (d) => void (d.scenarios.find((x) => x.id === c.id)!.name = n)); }}>Rename</MenuItem>
                  <MenuItem danger onClick={() => { commit('delete scenario', (d) => void (d.scenarios = d.scenarios.filter((x) => x.id !== c.id))); toast('Scenario deleted. Undo brings it back.'); }}>Delete</MenuItem>
                </Menu></span>
              )}
            </th>
          ))}</tr></thead>
          <tbody>
            {ROWS.map((row) => {
              const vs = row.v ? cols.map((c) => row.v!(c.r)) : [];
              const best = vs.length > 1 && Math.max(...vs) - Math.min(...vs) > 1e-9 ? (row.best === 'low' ? Math.min(...vs) : Math.max(...vs)) : undefined;
              return <tr key={row.l}><td>{row.l}</td>{cols.map((c, k) => <td key={c.id} className="r" style={best !== undefined && Math.abs(vs[k] - best) < 1e-9 ? { fontWeight: 700 } : undefined}>{row.f(c.r)}</td>)}</tr>;
            })}
            {!!diff.length && <tr><td colSpan={cols.length + 1} className="!pt-6 font-bold">Assumptions that differ</td></tr>}
            {diff.map((k) => <tr key={k}><td>{inputDef(k).label}</td>{cols.map((c) => <td key={c.id} className="r">{show(k, c.inputs[k])}</td>)}</tr>)}
          </tbody>
        </table></div>
      </Block>
    </Page>
  );
}

/** Change one assumption and add the outcome as a scenario, leaving the current plan alone. */
function WhatIf({ onAdd }: { onAdd: (name: string, i: PlanInputs) => void }) {
  const inputs = useStore((s) => s.project.inputs);
  const [k, setK] = useState<InputKey>('ordersPerDay');
  const d = inputDef(k), f = d.pct ? 100 : 1;
  const [v, setV] = useState<number | undefined>(Math.round(inputs.ordersPerDay * 1.3));
  const pick = (x: InputKey) => { setK(x); const e = inputDef(x), g = e.pct ? 100 : 1; setV(Math.round(Math.min((e.max ?? Infinity) * g, inputs[x] * g * 1.2) * 100) / 100); };
  return (
    <Block title="What if" note="Pick one assumption and a new value.">
      <div className="flex flex-wrap items-end gap-3">
        <div className="w-[280px] max-w-full"><Field label="Assumption"><select className="inp" value={k} onChange={(e) => pick(e.target.value as InputKey)}>
          {GROUPS.map((g) => <optgroup key={g.id} label={g.label}>{INPUT_KEYS.filter((x) => inputDef(x).group === g.id).map((x) => <option key={x} value={x}>{inputDef(x).label}</option>)}</optgroup>)}
        </select></Field></div>
        <div className="w-[130px]"><Field label={`Now ${fmt(inputs[k] * f, (inputs[k] * f) % 1 ? 2 : 0)}${d.pct ? '%' : ''}`}><Num value={v} onChange={setV} min={(d.min ?? 0) * f} max={d.max === undefined ? undefined : d.max * f} step={d.step ?? 1} unit={d.pct ? '%' : undefined} /></Field></div>
        <button className="btn btn-tonal" disabled={v === undefined || Math.abs(v / f - inputs[k]) < 1e-9} onClick={() => onAdd(`${d.label} ${fmt(v, v! % 1 ? 2 : 0)}${d.pct ? '%' : ''}`, { ...inputs, [k]: v! / f })}>Add to comparison</button>
      </div>
    </Block>
  );
}
