'use client';
import { useEffect, useState } from 'react';
import { useDerived } from '@/store/derived';
import { useStore } from '@/store/project';
import { defaultSim, simulateDay, SIM_KEYS, type SimResult, type SimSettings } from '@/lib/calc/simulate';
import type { ProcessKey } from '@/lib/calc/engine';
import { fmt, pct } from '@/lib/format';
import { Num } from '../ui';
import { Block, HUES, LineChart, Page } from './kit';

const clock = (min: number) => `${Math.floor(min / 60)}:${String(Math.round(min % 60)).padStart(2, '0')} h`;
const dur = (min: number) => (min < 1 ? 'under 1 min' : min < 90 ? `${fmt(min, 0)} min` : `${fmt(min / 60, 1)} h`);

export default function SimulateScreen() {
  const { plan } = useDerived();
  const inputs = useStore((s) => s.project.inputs);
  const [set, setSet] = useState<SimSettings>(() => defaultSim(plan, inputs));
  const [res, setRes] = useState<SimResult | null>(null);
  const [ran, setRan] = useState('');
  const [busy, setBusy] = useState(false);
  const sig = JSON.stringify([set, inputs, plan.processes.map((p) => p.stationsDrawn)]);
  const run = (s = set) => {
    setBusy(true);
    // Let the button repaint before the calculation holds the page.
    setTimeout(() => { setRes(simulateDay(inputs, plan, s)); setRan(JSON.stringify([s, inputs, plan.processes.map((p) => p.stationsDrawn)])); setBusy(false); }, 20);
  };
  useEffect(() => run(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const up = (patch: Partial<SimSettings>) => setSet({ ...set, ...patch });
  const stale = !!res && ran !== sig;

  const jam = res && [...res.stages].filter((s) => s.maxQueue.mean > 0).sort((a, b) => b.left.mean - a.left.mean || b.use.mean - a.use.mean)[0];
  const late = res ? Math.max(0, res.ordersIn.mean - res.ordersDone.mean) : 0;
  const title = !res ? 'Running the day' : late >= 1 ? `${fmt(late, 0)} orders miss the end of the day` : 'Every order leaves on time';
  const shown = res ? [...res.stages].sort((a, b) => b.maxQueue.mean - a.maxQueue.mean).slice(0, 3).sort((a, b) => SIM_KEYS.indexOf(a.key) - SIM_KEYS.indexOf(b.key)) : [];
  const inputsPanel = (
    <aside className="inputs" aria-label="Simulation settings">
      <h2 className="mb-1">People at each step</h2>
      <p className="text-[12.5px] text-[var(--ink-2)] mb-3">Working at the same time. A step with stations cannot use more people than the stations drawn.</p>
      <div className="flex flex-col gap-2">
        {SIM_KEYS.map((k: ProcessKey) => {
          const p = plan.processes.find((x) => x.key === k)!, v = set.people[k] ?? 0;
          const step = (d: number) => up({ people: { ...set.people, [k]: Math.max(0, v + d) } });
          return (
            <div key={k} className="flex items-center gap-1">
              <span className="flex-1 text-[13px]">{p.name}</span>
              <button className="icon-btn !w-8 !h-8" onClick={() => step(-1)} disabled={!v} aria-label={`One fewer: ${p.name}`}>−</button>
              <b className="num w-7 text-center">{v}</b>
              <button className="icon-btn !w-8 !h-8" onClick={() => step(1)} aria-label={`One more: ${p.name}`}>+</button>
            </div>
          );
        })}
      </div>
      <h2 className="mt-5 mb-3">The day</h2>
      <div className="flex flex-col gap-2.5">
        {([['load', 'Volume compared with the planned day', 100, 10, 1000], ['waiting', 'Orders already waiting at the start', 100, 5, 100], ['cutOff', 'Last order accepted, share of the day', 100, 5, 100]] as const).map(([k, l, f, st, mx]) => (
          <div key={k} className="grid grid-cols-[1fr_96px] gap-3 items-center"><span className="text-[13px] leading-snug">{l}</span><Num value={set[k] * f} onChange={(v) => v !== undefined && up({ [k]: v / f })} min={k === 'waiting' ? 0 : 5} max={mx} step={st} unit="%" /></div>
        ))}
        <div className="grid grid-cols-[1fr_96px] gap-3 items-center"><span className="text-[13px]">Days to simulate</span><Num value={set.runs} onChange={(v) => v && up({ runs: Math.round(v) })} min={1} max={100} step={5} dp={0} /></div>
      </div>
      <div className="flex flex-wrap gap-2 mt-4">
        <button className="btn btn-accent" onClick={() => run()} disabled={busy}>{busy ? 'Running…' : 'Run simulation'}</button>
        <button className="btn btn-ghost" onClick={() => { const d = { ...defaultSim(plan, inputs), load: 1 }; setSet(d); run(d); }}>Try an average day</button>
      </div>
      <button className="btn btn-ghost btn-sm mt-1" onClick={() => { const d = defaultSim(plan, inputs); setSet(d); run(d); }}>Back to planned staffing</button>
    </aside>
  );
  return (
    <Page title={title} inputs={inputsPanel} lead={!res ? 'Orders and trucks arrive at random and wait their turn at each step.' : <>
      {pct(res.onTime.mean, 0)} of orders are packed before the end of the shift, on average over {set.runs} simulated days. {jam && (jam.left.mean >= 1 ? `${jam.name} falls behind first.` : `${jam.name} is the busiest step, in use ${pct(jam.use.mean, 0)} of the time.`)}</>}>
      {stale && <p className="chip chip-warn mt-4 !text-[13px] !py-1.5">These results are from your earlier settings. Run the simulation again to update them.</p>}
      {res && (
        <div style={{ opacity: stale || busy ? 0.55 : 1 }}>
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-5 mt-7">
            {([['Orders packed', fmt(res.ordersDone.mean, 0), `${fmt(res.ordersDone.low, 0)} to ${fmt(res.ordersDone.high, 0)} on most days`], ['Order to packed', dur(res.orderTime.mean), `95% within ${dur(res.orderP95.mean)}`], ['Pallets put away', fmt(res.palletsInDone.mean, 0), 'received that day'], ['Pallets loaded', fmt(res.palletsOutDone.mean, 0), 'onto trucks']] as const).map(([l, v, sub]) => (
              <div key={l}><dt className="text-[13px] text-[var(--ink-2)]">{l}</dt><dd className="text-[24px] font-bold tracking-[-0.02em] num leading-tight">{v}</dd><dd className="text-[12.5px] text-[var(--ink-2)]">{sub}</dd></div>
            ))}
          </dl>
          <Block title="Work waiting through the day" note="Jobs in the queue at the three steps with the longest queues, average of all simulated days.">
            <LineChart x={shown[0].queue.map((_, k) => k * res.sample)} series={shown.map((s, k) => ({ name: s.name, color: HUES[k], y: s.queue }))} fx={clock} fy={(v) => fmt(v, v < 10 && v % 1 ? 1 : 0)} xStep={120} xLabel="Time since the first shift started" yLabel="Jobs waiting" />
          </Block>
          <Block title="Step by step">
            <div className="overflow-x-auto"><table className="grid-t min-w-[600px]">
              <thead><tr><th>Step</th><th className="r">People working</th><th className="r">Time in use</th><th className="r">Average wait</th><th className="r">Longest queue</th><th className="r">Left at the end</th></tr></thead>
              <tbody>{res.stages.map((s) => (
                <tr key={s.key}><td className="font-medium">{s.name}</td><td className="r">{s.working}{s.working < s.people && <span className="text-[var(--warn)]"> of {s.people}, no free station</span>}</td><td className="r">{pct(s.use.mean, 0)}</td><td className="r">{dur(s.wait.mean)}</td><td className="r">{fmt(s.maxQueue.mean, 0)}</td><td className="r">{s.left.mean >= 0.5 ? <span className="chip chip-warn">{fmt(s.left.mean, 0)}</span> : 0}</td></tr>
              ))}</tbody>
            </table></div>
          </Block>
        </div>
      )}
    </Page>
  );
}
