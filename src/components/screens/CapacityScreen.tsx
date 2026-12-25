'use client';
import { useDerived } from '@/store/derived';
import { useStore } from '@/store/project';
import { fmt, pct } from '@/lib/format';
import { Bars, Block, HUES, InputsPanel, Page, REST } from './kit';

export default function CapacityScreen({ onInputs }: { onInputs: () => void }) {
  const { plan, facts } = useDerived();
  const target = useStore((s) => s.project.inputs.targetOccupancy);
  const s = plan.storage, n = (v: number) => fmt(v, 0);
  const need = s.peakStock / target;
  const worst = plan.bottleneck;
  const title = !s.positions ? 'No pallet positions drawn yet' : s.gap >= 0 ? `Room for the peak, with ${n(s.gap)} positions spare` : `${n(-s.gap)} pallet positions short on a peak day`;
  const lead = !s.positions ? 'Add racks on the Design screen. This page then shows how full they get and what limits the building.'
    : <>The racks hold {n(s.positions)} pallets. A peak day needs {n(s.needed)}, so that no more than {pct(target, 0)} of the positions are full.</>;
  const cap = Math.max(...plan.limits.map((l) => Math.min(l.ratio, 3)), 1.2);
  return (
    <Page title={title} lead={lead} inputs={<InputsPanel onAll={onInputs} keys={['palletsInPerDay', 'dwellDays', 'peakFactor', 'growth', 'targetOccupancy', 'loadHeight', 'sprinklerGap', 'aisleWidth', 'palletsPerTruck', 'dockHours', 'dockWindow', 'doorUse']} />}>
      <Block title="Pallets in stock" note="The line marks the positions you have.">
        <Bars mark={s.positions} max={Math.max(s.positions, need) * 1.06} rows={[
          { key: 'avg', label: 'Average day', value: s.stock, text: n(s.stock), color: HUES[0], tip: `${pct(s.use, 0)} of the positions are full. Pallets received per day × days in stock.` },
          { key: 'peak', label: 'Peak day', value: s.peakStock, text: n(s.peakStock), color: HUES[0], tip: `${pct(s.peakUse, 0)} of the positions are full.` },
          { key: 'need', label: 'Positions to plan for', value: need, text: n(s.needed), color: HUES[1], tip: `Peak stock ÷ ${pct(target, 0)} target occupancy.` },
        ]} />
      </Block>
      <Block title="What limits the building" note={worst ? <>{worst.name} run out first, at about {n(plan.maxOrdersPerDay)} orders a day. The line marks exactly enough for a peak day.</> : 'Nothing to compare yet.'}>
        <Bars mark={1} max={cap} labelWidth={200} valueWidth={132} rows={plan.limits.map((l) => ({
          key: l.key, label: l.name, value: l.ratio, text: `${n(l.have)} of ${l.need < 10 ? fmt(l.need, 1) : n(Math.ceil(l.need))}`, color: l.ratio < 1 ? 'var(--err)' : HUES[0], tone: l.ratio < 1 ? ('err' as const) : undefined,
          tip: `You have ${n(l.have)} ${l.unit}; a peak day needs ${fmt(l.need, 1)}. That is ${fmt(l.ratio, 2)} times the need.`,
        }))} />
      </Block>
      <Block title="How the floor is used" note={`Shares of ${n(facts.usableArea)} m² of usable floor. Rack aisles lie inside the storage zones, so the shares overlap.`}>
        <Bars max={1} rows={[
          { key: 'st', label: 'Storage zones', value: s.storageShare, text: pct(s.storageShare, 0), color: HUES[1], tip: `${n(facts.storageArea)} m²` },
          { key: 'op', label: 'Working zones', value: s.operationShare, text: pct(s.operationShare, 0), color: HUES[0], tip: `${n(facts.operationArea)} m²` },
          { key: 'ai', label: 'Aisles and routes', value: s.aisleShare, text: pct(s.aisleShare, 0), color: REST, tip: `${n(facts.aisleArea)} m²` },
        ]} />
      </Block>
      <Block title="Building and racks">
        <table className="grid-t"><tbody>
          <tr><td>Building floor</td><td className="r">{n(facts.buildingArea)} m²</td></tr>
          <tr><td>Usable floor, less walls, columns and blocked areas</td><td className="r">{n(facts.usableArea)} m²</td></tr>
          <tr><td>Pallet positions per m² of building</td><td className="r">{fmt(facts.positions / (facts.buildingArea || 1), 2)}</td></tr>
          <tr><td>Rack levels that fit under the sprinklers</td><td className="r">{s.maxLevels}</td></tr>
          <tr><td>Narrowest rack aisle</td><td className="r">{facts.narrowestAisle ? `${fmt(facts.narrowestAisle, 2)} m` : 'No facing racks'}</td></tr>
          <tr><td>Dock doors drawn, and needed on a peak day</td><td className="r">{plan.docks.have} and {plan.docks.need}</td></tr>
        </tbody></table>
      </Block>
    </Page>
  );
}
