'use client';
import { useStore } from '@/store/project';
import { useDerived } from '@/store/derived';
import { Section, Stat } from '../ui';
import Icon from '../Icon';
import { fmt, m2, pct } from '@/lib/format';

export default function SpacePanel() {
  const { space: r, plan, checks } = useDerived();
  const setScreen = useStore((s) => s.setScreen);
  const select = useStore((s) => s.select);
  const setTab = useStore((s) => s.setRightTab);
  const zones = useStore((s) => s.project.zones);
  const B = r.buildingArea || 1;
  const segs = [
    { label: 'Occupied by equipment', v: r.occupied, c: '#1553b6' },
    { label: 'Equipment clearances', v: r.clearance, c: '#e8590c' },
  ];
  return (
    <>
      <Section title="Checks">
        {!checks.length && <p className="flex items-center gap-2"><span style={{ color: 'var(--ok)' }}><Icon name="check" size={18} /></span>Nothing overlaps and every rack fits.</p>}
        <ul className="flex flex-col gap-1">
          {checks.map((c, i) => (
            <li key={i}>
              <button className="w-full text-left flex gap-2.5 items-start px-2.5 py-2 rounded-[var(--r-xs)] bg-white hover:bg-[var(--surface-2)]" onClick={() => {
                if (c.screen !== 'design') return setScreen(c.screen);
                const p = useStore.getState().project;
                const refs = c.ids.map((id) => ({ kind: p.zones.some((z) => z.id === id) ? ('zone' as const) : p.walls.some((x) => x.id === id) ? ('wall' as const) : id === 'building' ? ('building' as const) : ('item' as const), id }));
                if (refs.length) select(refs);
              }}>
                <span className="mt-px shrink-0" style={{ color: c.level === 'error' ? 'var(--err)' : c.level === 'warning' ? 'var(--warn)' : 'var(--ink-2)' }}><Icon name={c.level === 'info' ? 'info' : 'warn'} size={17} /></span>
                <span>{c.text}</span>
              </button>
            </li>
          ))}
        </ul>
      </Section>

      <Section title="Floor space">
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Building footprint" value={m2(r.buildingArea, 1)} sub={`${fmt(r.buildingVolume, 0)} m³ clear volume`} />
          <Stat label="Allocated to zones" value={m2(r.allocated, 1)} sub={pct(r.allocated / B)} />
          <Stat label="Unallocated" value={m2(r.unallocated, 1)} sub={pct(r.unallocated / B)} tone={r.unallocated < 0 ? 'err' : undefined} />
          <Stat label="Aisle / walkway zones" value={m2(r.circulationZones, 1)} sub={pct(r.circulationZones / B)} />
          <Stat label="Occupied by equipment" value={m2(r.occupied, 1)} sub={pct(r.occupied / B)} />
          <Stat label="Clearances (not footprint)" value={m2(r.clearance, 1)} />
          <Stat label="Open floor" value={m2(r.openFloor, 1)} sub="building − occupied − clearance" />
          <Stat label="Pallet positions" value={fmt(r.storagePositions, 0)} sub={`${fmt(plan.storage.needed, 0)} needed`} tone={plan.storage.gap < 0 ? 'warn' : undefined} />
        </div>
        {r.doubleCounted > 1e-6 && (
          <div className="chip chip-warn mt-2" style={{ whiteSpace: 'normal' }}>
            Zones overlap: the plain sum of zone areas is {m2(r.allocatedSum, 1)}; {m2(r.doubleCounted, 1)} is shared and counted once above.
          </div>
        )}
        <div className="mt-3 h-3 rounded-full overflow-hidden flex bg-[var(--surface-2)]" title="Allocated share of the building">
          {r.zones.map((z) => {
            const zz = zones.find((x) => x.id === z.id);
            return <div key={z.id} style={{ width: `${(z.inBuilding / B) * 100}%`, background: zz?.color, borderRight: '1px solid #fff' }} title={`${z.name}: ${m2(z.inBuilding)}`} />;
          })}
        </div>
        <div className="mt-1 h-2 rounded-full overflow-hidden flex bg-[var(--surface-2)]" title="Equipment and clearance share">
          {segs.map((s) => <div key={s.label} style={{ width: `${(s.v / B) * 100}%`, background: s.c }} title={`${s.label}: ${m2(s.v)}`} />)}
        </div>
      </Section>

      <Section title="Zones">
        <table className="grid-t">
          <thead>
            <tr><th>Zone</th><th className="r">L × W m</th><th className="r">m²</th><th className="r">%</th><th className="r">Need</th><th className="r">Gap</th></tr>
          </thead>
          <tbody>
            {r.zones.map((z) => (
              <tr key={z.id} className="cursor-pointer" onClick={() => { select([{ kind: 'zone', id: z.id }]); setTab('properties'); }}>
                <td className="max-w-[110px] truncate">{z.name}</td>
                <td className="r">{fmt(z.length, 1)}×{fmt(z.width, 1)}{z.isRectangle ? '' : '*'}</td>
                <td className="r">{fmt(z.inBuilding, 1)}</td>
                <td className="r">{fmt(z.pctOfBuilding * 100, 1)}</td>
                <td className="r">{z.required !== undefined ? fmt(z.required, 0) : '—'}</td>
                <td className="r" style={{ color: z.delta === undefined ? undefined : z.delta < 0 ? 'var(--err)' : 'var(--ok)' }}>{z.delta !== undefined ? fmt(z.delta, 0) : '—'}</td>
              </tr>
            ))}
            {!r.zones.length && <tr><td colSpan={6} className="text-[var(--ink-2)]">No zones drawn yet.</td></tr>}
          </tbody>
        </table>
        <div className="text-[11px] text-[var(--ink-2)] mt-2">* irregular polygon: bounding-box dimensions shown; area is exact (shoelace / polygon clipping). Areas outside the building are excluded and flagged.</div>
      </Section>

      <Section title="Method">
        <ul className="text-[11px] text-[var(--ink-2)] list-disc ml-4 space-y-1">
          <li>All areas are computed from the project geometry in metres, never from screen pixels.</li>
          <li>Allocated area is the geometric union of zones clipped to the building, so overlaps are counted once and reported.</li>
          <li>Occupied area is the union of equipment footprints (doors, windows and gates excluded). Clearance is each item’s user-entered clearance envelope minus footprints.</li>
          <li>Clearances are the ones you enter; none are assumed.</li>
        </ul>
      </Section>
    </>
  );
}
