'use client';
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '@/store/project';
import type { BulkLayout, Item, ItemGroup } from '@/lib/model/types';
import { DEFAULT_LAYOUT } from '@/lib/calc/bulk';
import { applyGroup, evaluateGroup, makeGroupFromItem } from '@/lib/model/groups';
import { computeSpace } from '@/lib/calc/space';
import { rectPolygon } from '@/lib/geometry/polygon';
import { Field, Num, Stat } from '../ui';
import { fmt, m2 } from '@/lib/format';

/**
 * Bulk layout: quantity, rows/columns, orientation, spacing, aisles and an optional target zone.
 * Edits are a draft shown as a live preview on the plan; “Apply” writes them as one undo step.
 */
export default function BulkPanel({ item, group, initialQuantity, onDone }: { item: Item; group?: ItemGroup; initialQuantity?: number; onDone?: () => void }) {
  const project = useStore((s) => s.project);
  const setPreview = useStore((s) => s.setBulkPreview);
  const zoneUnder = useMemo(() => project.zones.find((z) => {
    const xs = z.polygon.map((q) => q.x), ys = z.polygon.map((q) => q.y);
    return item.x >= Math.min(...xs) && item.x <= Math.max(...xs) && item.y >= Math.min(...ys) && item.y <= Math.max(...ys);
  }), [project.zones, item.x, item.y]);
  const start: BulkLayout = group?.layout ?? { ...DEFAULT_LAYOUT, quantity: initialQuantity ?? 10, zoneId: zoneUnder?.id };
  const [d, setD] = useState<BulkLayout>(start);
  const [orientationRot, setRot] = useState(group?.rotation ?? 0);
  const key = JSON.stringify(group?.layout) + group?.id;
  useEffect(() => {
    setD(group?.layout ?? { ...DEFAULT_LAYOUT, quantity: initialQuantity ?? 10, zoneId: zoneUnder?.id });
    setRot(group?.rotation ?? 0);
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps

  // Apply the draft to a scratch copy of the project, so the preview and its clash count match what Apply will do.
  const { result, clashSlots, overlaps, clearanceHits } = useMemo(() => {
    const scratch = structuredClone(project);
    let gid: string | undefined;
    if (group) {
      Object.assign(scratch.groups.find((x) => x.id === group.id)!, { layout: d, rotation: orientationRot });
      applyGroup(scratch, group.id, item);
      gid = group.id;
    } else {
      gid = makeGroupFromItem(scratch, item.id, d);
    }
    const g = scratch.groups.find((x) => x.id === gid)!;
    const result = evaluateGroup(scratch, g, item);
    // Placed units, in slot order (applyGroup writes members in placed-slot order).
    const members = scratch.items.filter((i) => i.groupId === gid).map((i) => i.id);
    const mine = new Set(members);
    const hit = new Set<string>();
    let overlaps = 0, clearanceHits = 0;
    for (const w of computeSpace(scratch).warnings) {
      if (w.kind !== 'geometry' || w.level === 'info') continue;
      const inside = w.ids.filter((id) => mine.has(id));
      // Only clashes between a new unit and something that was already on the plan.
      if (!inside.length || inside.length === w.ids.length) continue;
      inside.forEach((id) => hit.add(id));
      if (w.level === 'error') overlaps++; else clearanceHits++;
    }
    const placedIdx = result.slots.flatMap((s, i) => (s.placed ? [i] : []));
    const clashSlots = new Set(members.flatMap((id, k) => (hit.has(id) && placedIdx[k] !== undefined ? [placedIdx[k]] : [])));
    return { result, clashSlots, overlaps, clearanceHits };
  }, [project, group, d, item, orientationRot]);

  const changed = !group || JSON.stringify(group.layout) !== JSON.stringify(d) || group.rotation !== orientationRot;
  useEffect(() => {
    if (!changed) return setPreview(null);
    setPreview({
      rects: result.slots.map((s) => rectPolygon(s.x, s.y, item.length, item.width, s.rotation)),
      ok: result.slots.map((s, i) => s.placed && s.inZone && s.inBuilding && !clashSlots.has(i)),
      outline: result.outline,
    });
  }, [result, clashSlots, item.length, item.width, setPreview, changed]);
  useEffect(() => () => setPreview(null), [setPreview]);

  const set = <K extends keyof BulkLayout>(k: K, v: BulkLayout[K]) => setD((x) => ({ ...x, [k]: v }));
  const apply = () => {
    const s = useStore.getState();
    if (group) s.updateGroup(group.id, { layout: d, rotation: orientationRot });
    else s.makeBulk(item.id, d);
    onDone?.();
  };
  const fits = result.slots.filter((x) => x.inZone && x.inBuilding).length;
  const clear = result.slots.filter((x, i) => x.placed && x.inZone && x.inBuilding && !clashSlots.has(i)).length;
  const errors = result.warnings.filter((w) => w.level === 'error');
  const warns = result.warnings.filter((w) => w.level !== 'error');
  const zone = project.zones.find((z) => z.id === d.zoneId);

  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-3 gap-2">
        <Field label="Quantity"><Num value={d.quantity} onChange={(v) => v && set('quantity', Math.max(1, Math.min(5000, Math.round(v))))} min={1} max={5000} step={1} dp={0} /></Field>
        <Field label="Columns" hint="Units per row. Leave at 0 to arrange automatically."><Num value={d.columns} onChange={(v) => set('columns', Math.max(0, Math.round(v ?? 0)))} min={0} step={1} dp={0} placeholder="auto" /></Field>
        <Field label="Rows"><input className="inp num bg-[var(--panel-2)]" readOnly value={result.rows} title="Follows from quantity ÷ columns" /></Field>
      </div>
      <div className="flex items-center gap-2">
        <span className="lbl w-[74px]">Orientation</span>
        <div className="seg flex-1" role="group" aria-label="Unit orientation">
          <button className="flex-1" aria-pressed={d.orientation === 0} onClick={() => set('orientation', 0)} title="Long side along the row">Lengthwise</button>
          <button className="flex-1" aria-pressed={d.orientation === 90} onClick={() => set('orientation', 90)} title="Units turned 90°, short side along the row">Crosswise</button>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Gap between units" hint="Along a row"><Num value={d.spacingX} onChange={(v) => v !== undefined && set('spacingX', Math.max(0, v))} unit="m" min={0} step={0.1} /></Field>
        <Field label="Gap between rows"><Num value={d.spacingY} onChange={(v) => v !== undefined && set('spacingY', Math.max(0, v))} unit="m" min={0} step={0.1} /></Field>
        <Field label="Aisle width" hint="A cross aisle replaces the row gap"><Num value={d.aisleWidth} onChange={(v) => set('aisleWidth', Math.max(0, v ?? 0))} unit="m" min={0} step={0.1} placeholder="none" /></Field>
        <Field label="Aisle after every" hint="Number of rows between aisles; 0 = no aisles"><Num value={d.aisleEvery} onChange={(v) => set('aisleEvery', Math.max(0, Math.round(v ?? 0)))} unit="rows" min={0} step={1} dp={0} placeholder="none" /></Field>
        {group ? <Field label="Turn arrangement" hint="Rotates the whole block around its first corner"><Num value={orientationRot} onChange={(v) => v !== undefined && setRot(((v % 360) + 360) % 360)} unit="°" step={90} /></Field> : <div />}
        <Field label="Target zone">
          <select className="inp" value={d.zoneId ?? ''} onChange={(e) => set('zoneId', e.target.value || undefined)}>
            <option value="">None</option>
            {project.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
        </Field>
      </div>
      <label className={`flex items-center gap-2 text-[13px] ${zone ? '' : 'opacity-40'}`}>
        <input type="checkbox" className="w-4 h-4 accent-[var(--ink)]" disabled={!zone} checked={d.fitWithinZone} onChange={(e) => set('fitWithinZone', e.target.checked)} />
        Fit within zone (place only units that fit; sizes and gaps stay as set)
      </label>
      {!group && zone && <p className="text-[12px] text-[var(--ink-2)] -mt-1">Starts at the top-left corner of “{zone.name}”.</p>}

      <div className="rounded-xl p-3 grid grid-cols-3 gap-x-3 gap-y-2" style={{ background: 'var(--panel-2)' }}>
        <Stat label="Requested" value={fmt(result.requested, 0)} />
        <Stat label="Fit and clear" value={fmt(clear, 0)} sub={clashSlots.size ? `${fmt(fits, 0)} fit, ${fmt(clashSlots.size, 0)} clash` : zone ? 'inside the zone' : 'inside the building'} tone={clear < result.requested ? 'warn' : 'ok'} />
        <Stat label="Overflow" value={fmt(result.requested - fits, 0)} sub={result.requested - fits ? (d.fitWithinZone ? 'not placed' : 'placed, sticking out') : undefined} tone={result.requested - fits ? 'err' : undefined} />
        <Stat label="Each unit" value={m2(result.unitArea, 2)} sub={`${fmt(item.length, 2)} × ${fmt(item.width, 2)} m`} />
        <Stat label="Equipment" value={m2(result.equipmentArea, 1)} sub="footprints" />
        <Stat label="Arrangement" value={m2(result.arrangementArea, 1)} sub="with gaps, aisles" />
        <Stat label="Needs width" value={`${fmt(result.requiredWidth, 2)} m`} />
        <Stat label="Needs depth" value={`${fmt(result.requiredDepth, 2)} m`} />
        <Stat label="Aisles" value={m2(result.aisleArea, 1)} sub="counted once" />
      </div>
      {clashSlots.size > 0 && (
        <div className="chip chip-err" style={{ whiteSpace: 'normal', padding: '4px 8px' }}>
          {clashSlots.size} {clashSlots.size === 1 ? 'unit clashes' : 'units clash'} with what is already on the plan
          {overlaps ? ` (${overlaps} ${overlaps === 1 ? 'overlap' : 'overlaps'}${clearanceHits ? `, ${clearanceHits} clearance ${clearanceHits === 1 ? 'conflict' : 'conflicts'}` : ''})` : clearanceHits ? ` (${clearanceHits} clearance ${clearanceHits === 1 ? 'conflict' : 'conflicts'})` : ''}.
          {' '}They are marked red on the plan. Move the template, change the gaps or lower the quantity to clear them, or place them anyway.
        </div>
      )}
      {[...errors, ...warns].map((w, i) => (
        <div key={i} className={`chip ${w.level === 'error' ? 'chip-err' : 'chip-warn'}`} style={{ whiteSpace: 'normal', padding: '4px 8px' }}>{w.message}</div>
      ))}
      {item.clearance ? (
        <p className="text-[12px] text-[var(--ink-2)]">Each unit keeps its {item.clearance} m {item.clearanceMode === 'shared' ? 'shared' : 'exclusive'} clearance. Gaps and aisles are reported separately, so clearance is not counted twice.</p>
      ) : null}
      <div className="flex gap-2">
        <button className="btn btn-accent flex-1 justify-center" disabled={!changed} onClick={apply}>
          {group ? (changed ? `Apply · ${result.placed} placed` : 'No changes') : `Place ${result.placed} ${result.placed === 1 ? 'unit' : 'units'}`}
        </button>
        {changed && group && <button className="btn" onClick={() => { setD(group.layout); setRot(group.rotation); }}>Reset</button>}
      </div>
    </div>
  );
}
