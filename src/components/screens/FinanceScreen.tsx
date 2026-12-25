'use client';
import { useMemo } from 'react';
import { useDerived } from '@/store/derived';
import { useStore } from '@/store/project';
import { sensitivity } from '@/lib/calc/engine';
import { inputDef, type InputKey } from '@/lib/calc/inputs';
import { uid } from '@/lib/model/factory';
import { fmt, pct } from '@/lib/format';
import { Num, Txt } from '../ui';
import Icon from '../Icon';
import { Bars, Block, eur2, eurK, HUES, InputsPanel, LineChart, Page } from './kit';

const DRIVERS: InputKey[] = ['ordersPerDay', 'wage', 'minPack', 'minPickLine', 'productivity', 'rent', 'consumables', 'linesPerOrder', 'fitOut', 'energyPrice'];

export default function FinanceScreen({ onInputs }: { onInputs: () => void }) {
  const { plan, facts } = useDerived();
  const inputs = useStore((s) => s.project.inputs);
  const F = plan.finance, perDay = F.ordersPerYear / (inputs.workDays || 1);
  const sens = useMemo(() => sensitivity(inputs, facts, DRIVERS).filter((s) => Math.abs(s.up) > 5e-4 || Math.abs(s.down) > 5e-4).slice(0, 8), [inputs, facts]);
  const cost = [
    ['Direct labour', F.labourDirect], ['Indirect labour', F.labourIndirect], ['Rent', F.rent], ['Electricity', F.energy], ['Lift trucks', F.trucks],
    ['Write-off', F.writeOff], ['Packaging', F.consumables], ['Your yearly costs', F.entered], ['Insurance, IT and other', F.other],
  ] as const;
  const be = F.breakEvenPerDay;
  const maxX = Math.max(perDay * 1.6, Math.min((be ?? 0) * 1.25, perDay * 4), 100);
  const xs = Array.from({ length: 61 }, (_, k) => (maxX * k) / 60);
  const span = Math.max(...sens.flatMap((s) => [Math.abs(s.up), Math.abs(s.down)]), 1e-6);
  return (
    <Page title={`${eur2(F.perOrder)} to handle one order`} inputs={<InputsPanel onAll={onInputs} groups={['finance']} />}
      lead={<>{eurK(F.total)} a year in all. {be === undefined ? 'Income per order does not cover the cost of handling it, so there is no break-even volume.' : <>Income covers cost from {fmt(be, 0)} orders a day; the plan has {fmt(perDay, 0)}.</>}{F.missing[0] ? ` ${F.missing[0]}` : ''}</>}>
      <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-5 mt-7">
        {([['Result per year', eurK(F.result), F.result >= 0 ? 'income more than cost' : 'cost more than income'], ['Cost per pallet moved', eur2(F.perPallet), 'in and out'], ['Cost per m²', `€${fmt(F.perM2, 0)}`, 'of building, per year'], ['Investment', eurK(F.investment), F.paybackYears ? `paid back in ${fmt(F.paybackYears, 1)} years` : 'not paid back at this price']] as const).map(([l, v, sub]) => (
          <div key={l}><dt className="text-[13px] text-[var(--ink-2)]">{l}</dt><dd className="text-[24px] font-bold tracking-[-0.02em] num leading-tight">{v}</dd><dd className="text-[12.5px] text-[var(--ink-2)]">{sub}</dd></div>
        ))}
      </dl>
      <Block title="Where the money goes" note="Cost per year.">
        <Bars rows={cost.filter((c) => c[1] > 0).sort((a, b) => b[1] - a[1]).map(([l, v]) => ({ key: l, label: l, value: v, text: eurK(v), color: HUES[0], tip: `${pct(v / F.total, 0)} of the total, ${eur2(v / (F.ordersPerYear || 1))} per order` }))} />
      </Block>
      <Block title="Break-even" note="Yearly income and cost at different volumes, with building and equipment unchanged.">
        <LineChart x={xs} xLabel="Orders per day" yLabel="Euros per year" fx={(v) => fmt(v, 0)} fy={eurK} marker={{ x: perDay, label: 'Your plan' }}
          series={[{ name: 'Income', color: HUES[0], y: xs.map((x) => x * inputs.workDays * inputs.price) }, { name: 'Cost', color: HUES[1], y: xs.map((x) => F.fixed + x * inputs.workDays * F.variablePerOrder) }]} />
      </Block>
      <Block title="What moves the cost per order" note="Change in cost per order when one input goes 10% down or up.">
        <div className="flex gap-5 mb-2 text-[13px]"><span className="inline-flex items-center gap-2"><i className="w-3 h-3 rounded-[3px]" style={{ background: HUES[0] }} />10% lower</span><span className="inline-flex items-center gap-2"><i className="w-3 h-3 rounded-[3px]" style={{ background: HUES[1] }} />10% higher</span></div>
        {sens.map((s) => (
          <div key={s.key} className="row py-[6px]" style={{ gridTemplateColumns: 'minmax(110px, 200px) 62px minmax(60px, 1fr) 62px' }}>
            <span className="text-[13.5px] leading-tight">{inputDef(s.key).label}</span>
            <span className="num text-right text-[12.5px]">{delta(Math.min(s.up, s.down))}</span>
            <span className="relative h-[18px]"><span className="absolute inset-y-[-3px] left-1/2 w-px bg-[var(--line-strong)]" />
              {([[s.down, HUES[0]], [s.up, HUES[1]]] as const).map(([v, c]) => <i key={c} className="absolute inset-y-0" style={{ background: c, width: `calc(${(Math.abs(v) / span) * 50}% - 1px)`, ...(v < 0 ? { right: 'calc(50% + 1px)', borderRadius: '4px 0 0 4px' } : { left: 'calc(50% + 1px)', borderRadius: '0 4px 4px 0' }) }} />)}
            </span>
            <span className="num text-[12.5px]">{delta(Math.max(s.up, s.down))}</span>
          </div>
        ))}
      </Block>
      <OwnCosts />
    </Page>
  );
}
const delta = (v: number) => `${v < 0 ? '−' : '+'}€${fmt(Math.abs(v), 2)}`;

/** Amounts of your own that no input covers. */
function OwnCosts() {
  const lines = useStore((s) => s.project.budget.lines);
  const commit = useStore((s) => s.commit);
  const add = (kind: 'one-off' | 'annual') => commit('add cost', (p) => void p.budget.lines.push({ id: uid('bud'), label: kind === 'annual' ? 'Yearly cost' : 'Purchase', kind, source: 'estimate' }));
  const up = (id: string, patch: object) => commit(`cost ${id}`, (p) => void Object.assign(p.budget.lines.find((l) => l.id === id)!, patch));
  return (
    <Block title="Your own costs" note="Add quotes or bills that the inputs do not cover. They count at once.">
      <div className="flex flex-col gap-2">
        {lines.map((l) => (
          <div key={l.id} className="grid grid-cols-[minmax(0,1fr)_130px_130px_36px] max-sm:grid-cols-2 gap-2 items-center">
            <Txt value={l.label} onChange={(v) => up(l.id, { label: v })} />
            <select className="inp" aria-label="How often" value={l.kind} onChange={(e) => up(l.id, { kind: e.target.value })}><option value="one-off">Once</option><option value="annual">Every year</option></select>
            <Num value={l.amount} onChange={(v) => up(l.id, { amount: v })} min={0} step={500} unit="€" placeholder="Amount" />
            <button className="icon-btn" aria-label={`Remove ${l.label}`} onClick={() => commit('remove cost', (p) => void (p.budget.lines = p.budget.lines.filter((x) => x.id !== l.id)))}><Icon name="close" size={16} /></button>
          </div>
        ))}
        <div className="flex gap-2"><button className="btn btn-sm" onClick={() => add('annual')}>Add a yearly cost</button><button className="btn btn-sm" onClick={() => add('one-off')}>Add a purchase</button></div>
      </div>
    </Block>
  );
}
