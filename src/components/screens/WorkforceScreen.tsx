'use client';
import { useDerived } from '@/store/derived';
import { useStore } from '@/store/project';
import { fmt } from '@/lib/format';
import { Bars, Block, HUES, InputsPanel, Page, REST } from './kit';

export default function WorkforceScreen({ onInputs }: { onInputs: () => void }) {
  const { plan } = useDerived();
  const i = useStore((s) => s.project.inputs);
  const n = (v: number) => fmt(v, 0), top = [...plan.processes].sort((a, b) => b.fte - a.fte)[0];
  const atOnce = plan.processes.reduce((s, x) => s + x.peakPeople, 0);
  const short = plan.processes.filter((x) => x.station && x.stationsDrawn < x.stationsNeeded);
  return (
    <Page title={`About ${n(plan.totalFte)} full-time staff`} lead={<>{top.name} takes the most work, {fmt(top.fte, 1)} people. On a peak day about {n(atOnce)} people work on the floor at once.</>} inputs={<InputsPanel onAll={onInputs} groups={['labour', 'times']} />}>
      <Block title="Staff by process" note="Full-time staff on the payroll for an average day, with holiday and sickness covered.">
        <Bars rows={[
          ...plan.processes.map((x) => ({ key: x.key, label: x.name, value: x.fte, text: fmt(x.fte, 1), color: HUES[0], tip: `${n(x.volume)} ${x.unit} a day × ${fmt(x.minutes, 1)} min` })),
          { key: 'indirect', label: 'Indirect staff', value: plan.indirectFte, text: fmt(plan.indirectFte, 1), color: REST, tip: 'Supervision, cleaning and stock control, as a share of direct staff.' },
        ]} />
      </Block>
      <Block title="People and stations on a peak day" note={short.length ? `Too few stations are drawn for ${short.map((x) => x.name.toLowerCase()).join(', ')}.` : 'Every step has the stations it needs.'}>
        <div className="overflow-x-auto"><table className="grid-t min-w-[560px]">
          <thead><tr><th>Process</th><th className="r">Volume, peak day</th><th className="r">People at once</th><th className="r">Stations needed</th><th className="r">Stations drawn</th></tr></thead>
          <tbody>{plan.processes.map((x) => (
            <tr key={x.key}><td className="font-medium">{x.name}</td><td className="r">{n(x.peakVolume)} {x.unit}</td><td className="r">{fmt(x.peakPeople, 1)}</td>
              <td className="r">{x.station ? x.stationsNeeded : <span className="text-[var(--ink-2)]">None</span>}</td>
              <td className="r">{x.station ? <span className={x.stationsDrawn < x.stationsNeeded ? 'chip chip-err' : ''}>{x.stationsDrawn}</span> : ''}</td></tr>
          ))}</tbody>
          <tfoot><tr><td>Total</td><td /><td className="r">{fmt(atOnce, 1)}</td><td /><td /></tr></tfoot>
        </table></div>
      </Block>
      <Block title="How the number is reached">
        <p className="max-w-[66ch]">A paid shift of {fmt(i.hoursPerShift, 1)} hours gives {fmt(i.hoursPerShift * (1 - i.breakShare) * i.productivity, 2)} hours on task after breaks and small delays. Allowing for holiday, sickness and training, one person on the payroll delivers {fmt(i.hoursPerShift * (1 - i.breakShare) * i.productivity * (1 - i.absence), 2)} hours per working day. Staff needed is the work in hours divided by that figure.</p>
      </Block>
    </Page>
  );
}
