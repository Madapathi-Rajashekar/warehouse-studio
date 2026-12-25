'use client';
import { useLibrary } from '@/store/library';
import { useStore } from '@/store/project';
import { useSpace } from '@/store/derived';
import type { Item, ItemGroup, RackSpec, Zone } from '@/lib/model/types';
import BulkPanel from './BulkPanel';
import AnnotationProps from './AnnotationProps';
import { GATE_TYPES, ZONE_TEMPLATES, catalogEntry } from '@/lib/model/catalog';
import { useState } from 'react';
import { bounds, centroid, perimeter, polygonArea, rectangleSides, rectPolygon, rectFromCorner } from '@/lib/geometry/polygon';
import { useThumbs } from '../library/ThumbBaker';
import { newNote } from '@/lib/model/factory';
import { Field, Num, Section, Stat, Txt } from '../ui';
import { fmt, m2, pct, euro } from '@/lib/format';
import { maxLevels } from '@/lib/calc/rack';

export default function PropertiesPanel() {
  const sel = useStore((s) => s.selection);
  const p = useStore((s) => s.project);
  if (!sel.length) return <Empty />;
  if (sel.length > 1) {
    // Several members of one arrangement count as that arrangement.
    const gids = new Set(sel.map((r) => p.items.find((i) => i.id === r.id)?.groupId));
    const only = gids.size === 1 ? [...gids][0] : undefined;
    const g = only ? p.groups.find((x) => x.id === only) : undefined;
    const it = g && p.items.find((i) => i.groupId === g.id);
    if (g && it) return <GroupProps g={g} it={it} />;
    return <Multi />;
  }
  const s = sel[0];
  if (s.kind === 'building') return <BuildingProps />;
  if (s.kind === 'item') {
    const it = p.items.find((i) => i.id === s.id);
    if (!it) return <Empty />;
    const g = it.groupId ? p.groups.find((x) => x.id === it.groupId) : undefined;
    return g ? <GroupProps g={g} it={it} /> : <ItemProps it={it} />;
  }
  if (s.kind === 'annotation') {
    const a = p.annotations.find((x) => x.id === s.id);
    return a ? <AnnotationProps a={a} /> : <Empty />;
  }
  if (s.kind === 'zone') {
    const z = p.zones.find((i) => i.id === s.id);
    return z ? <ZoneProps z={z} /> : <Empty />;
  }
  if (s.kind === 'wall') {
    const w = p.walls.find((i) => i.id === s.id);
    if (!w) return <Empty />;
    const wall = w;
    const L = w.locked;
    // Guard the mutation too, so a locked wall can't change through any stale field.
    const up = (fn: (x: NonNullable<typeof wall>) => void) => useStore.getState().commit('wall', (d) => {
      const x = d.walls.find((i) => i.id === w.id);
      if (x && !x.locked) fn(x);
    });
    return (
      <Section title="Interior wall">
        <div className="grid grid-cols-2 gap-2">
          <Field label="Start X"><Num value={w.a.x} onChange={(v) => v !== undefined && up((x) => void (x.a.x = v))} unit="m" disabled={L} /></Field>
          <Field label="Start Y"><Num value={w.a.y} onChange={(v) => v !== undefined && up((x) => void (x.a.y = v))} unit="m" disabled={L} /></Field>
          <Field label="End X"><Num value={w.b.x} onChange={(v) => v !== undefined && up((x) => void (x.b.x = v))} unit="m" disabled={L} /></Field>
          <Field label="End Y"><Num value={w.b.y} onChange={(v) => v !== undefined && up((x) => void (x.b.y = v))} unit="m" disabled={L} /></Field>
          <Field label="Thickness"><Num value={w.thickness} onChange={(v) => v && up((x) => void (x.thickness = v))} unit="m" min={0.02} disabled={L} /></Field>
          <Field label="Height"><Num value={w.height} onChange={(v) => v && up((x) => void (x.height = v))} unit="m" min={0.1} disabled={L} /></Field>
        </div>
        <div className="mt-2 text-[12px] num">Length {fmt(Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y), 2)} m</div>
        <Actions locked={w.locked} />
      </Section>
    );
  }
  return <Empty />;
}

function Empty() {
  return (
    <>
      <BuildingCard />
      <details className="more">
        <summary>Keyboard shortcuts</summary>
        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-[12.5px] px-4 pb-3 text-[var(--ink-2)]">
          <span>Undo / redo</span><span>⌘Z, ⇧⌘Z</span>
          <span>Copy / cut</span><span>⌘C, ⌘X</span>
          <span>Paste / in place</span><span>⌘V, ⇧⌘V</span>
          <span>Duplicate</span><span>⌘D</span>
          <span>Rotate 90° / 15°</span><span>R, E</span>
          <span>Nudge (×10)</span><span>Arrows (+Shift)</span>
          <span>Lock</span><span>L</span>
          <span>Group / ungroup</span><span>⌘G, ⇧⌘G</span>
          <span>Delete</span><span>Del / ⌫</span>
          <span>Plan / 3D views</span><span>1 to 5</span>
          <span>Fit to screen</span><span>F</span>
        </div>
      </details>
    </>
  );
}

/** Keyed on the outline so its draft fields follow a new or edited building. */
function BuildingCard() {
  const b = useStore((s) => s.project.building);
  const id = useStore((s) => s.project.id);
  return <BuildingCardInner key={`${id}|${b.outline.map((q) => `${q.x},${q.y}`).join(';')}`} />;
}

function BuildingCardInner() {
  const b = useStore((s) => s.project.building);
  const commit = useStore((s) => s.commit);
  const space = useSpace();
  const rect = rectangleSides(b.outline);
  const bb = bounds(b.outline);
  const [L, setL] = useState<number | undefined>(rect ? bb.width : undefined);
  const [W, setW] = useState<number | undefined>(rect ? bb.height : undefined);
  const changed = !!L && !!W && (!rect || Math.abs(L - bb.width) > 1e-9 || Math.abs(W - bb.height) > 1e-9);
  return (
    <Section title="Your building" right={b.dimSource === 'unconfirmed' ? <span className="chip chip-warn">size not confirmed</span> : <span className="chip chip-ok">measured</span>}>
      <div className="text-[28px] font-bold leading-none num tracking-[-0.02em]">{fmt(space.buildingArea, 0)} m²</div>
      <div className="text-[12.5px] text-[var(--ink-2)] mb-3 num">{fmt(space.buildingVolume, 0)} m³ inside, {rect ? `${fmt(bb.width, 2)} × ${fmt(bb.height, 2)} m` : `${b.outline.length}-corner shape`}</div>
      <div className="grid grid-cols-3 gap-2">
        <Field label="Length"><Num value={L} onChange={setL} unit="m" min={1} step={1} /></Field>
        <Field label="Width"><Num value={W} onChange={setW} unit="m" min={1} step={1} /></Field>
        <Field label="Clear height"><Num value={b.clearHeight} onChange={(v) => v && commit('height', (p) => void (p.building.clearHeight = v))} unit="m" min={2} step={0.5} /></Field>
      </div>
      {(changed || b.dimSource === 'unconfirmed') && (
        <button
          className="btn btn-accent mt-2 w-full justify-center"
          disabled={!L || !W}
          onClick={() => commit('building size', (p) => {
            p.building.outline = rectFromCorner(bb.minX || 0, bb.minY || 0, L!, W!);
            p.building.dimSource = 'user';
          })}
        >
          {changed ? `Use ${fmt(L! * W!, 0)} m² rectangle` : 'These are the measured sizes'}
        </button>
      )}
      <details className="mt-2 -mx-3">
        <summary className="px-3 py-1.5 text-[12.5px] font-semibold text-[var(--ink-2)] cursor-pointer">Walls, colours and irregular shapes</summary>
        <div className="px-3 pt-1 flex flex-col gap-2">
          <Field label="Wall thickness"><Num value={b.wallThickness} onChange={(v) => v && commit('wall t', (p) => void (p.building.wallThickness = v))} unit="m" min={0.05} step={0.05} /></Field>
          <div className="flex gap-3 text-[13px] items-center flex-wrap">
            {(['wallColor', 'floorColor', 'roofColor'] as const).map((k) => (
              <label key={k} className="flex items-center gap-1.5 cursor-pointer">
                <input type="color" value={b[k]} onChange={(e) => commit('colour', (p) => void (p.building[k] = e.target.value))} className="w-7 h-7 rounded border-0 p-0 bg-transparent" />
                {k === 'wallColor' ? 'Walls' : k === 'floorColor' ? 'Floor' : 'Roof'}
              </label>
            ))}
          </div>
          <p className="text-[12px] text-[var(--ink-2)]">Not a rectangle? Choose Building in the library, then Draw building shape, or click the outer wall and drag its corners.</p>
        </div>
      </details>
    </Section>
  );
}

function Actions({ locked, extra }: { locked: boolean; extra?: React.ReactNode }) {
  const s = useStore();
  return (
    <div className="flex flex-wrap gap-1.5 mt-3">
      <button className="btn btn-sm" onClick={s.toggleLockSelection} title="L">{locked ? 'Unlock' : 'Lock'}</button>
      <button className="btn btn-sm" onClick={s.copySelection} title="⌘C">Copy</button>
      <button className="btn btn-sm" onClick={s.duplicateSelection} title="⌘D">Duplicate</button>
      <button className="btn btn-sm" onClick={() => useLibrary.getState().setSaving(true)} title="Keep this in your library to reuse in any layout">Save to library</button>
      <button className="btn btn-sm" onClick={() => s.rotateSelection(90)} disabled={locked} title="R">Rotate 90°</button>
      <button className="btn btn-sm" onClick={() => {
        const sel = s.selection[0];
        s.addNote(newNote({ targetId: sel.id, title: 'Note' }));
      }}>Add note</button>
      {extra}
      <button className="btn btn-sm" style={{ color: 'var(--err)' }} onClick={s.deleteSelection} disabled={locked} title="Delete">Delete</button>
    </div>
  );
}

function Multi() {
  const s = useStore();
  const space = useSpace();
  const items = s.project.items.filter((i) => s.selection.some((x) => x.id === i.id));
  const zones = s.project.zones.filter((i) => s.selection.some((x) => x.id === i.id));
  return (
    <Section title={`${s.selection.length} objects selected`}>
      <div className="grid grid-cols-2 gap-3 mb-3">
        <Stat label="Item footprint" value={m2(items.reduce((a, i) => a + (space.items[i.id]?.totalFootprint ?? 0), 0), 2)} />
        <Stat label="Zone area" value={m2(zones.reduce((a, z) => a + polygonArea(z.polygon), 0), 1)} />
      </div>
      {items.length > 0 && items.every((i) => i.rack) && <div className="mb-3"><RackFields ids={items.map((i) => i.id)} it={items[0]} /></div>}
      <div className="sec mb-1">Align</div>
      <div className="flex flex-wrap gap-1.5 mb-2">
        {(['left', 'right', 'top', 'bottom', 'vcenter', 'hcenter'] as const).map((m) => (
          <button key={m} className="btn btn-sm" onClick={() => s.alignSelection(m)}>{m === 'vcenter' ? 'centre X' : m === 'hcenter' ? 'centre Y' : m}</button>
        ))}
      </div>
      <div className="flex flex-wrap gap-1.5">
        <button className="btn btn-sm" onClick={s.groupSelection}>Group</button>
        <button className="btn btn-sm" onClick={s.ungroupSelection}>Ungroup</button>
        <button className="btn btn-sm" onClick={s.toggleLockSelection}>Lock / unlock</button>
        <button className="btn btn-sm" onClick={s.copySelection} title="⌘C">Copy</button>
        <button className="btn btn-sm" onClick={s.duplicateSelection}>Duplicate</button>
        <button className="btn btn-sm" onClick={() => useLibrary.getState().setSaving(true)} title="Keep these together in your library to reuse in any layout">Save to library</button>
        <button className="btn btn-sm" onClick={() => s.rotateSelection(90)}>Rotate 90°</button>
        <button className="btn btn-sm" style={{ color: 'var(--err)' }} onClick={s.deleteSelection}>Delete</button>
      </div>
    </Section>
  );
}

function BuildingProps() {
  const p = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const space = useSpace();
  const o = p.building.outline;
  const bb = bounds(o);
  return (
    <>
      <BuildingCard />
      <Section title="Shape">
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Bounding box" value={`${fmt(bb.width, 2)} × ${fmt(bb.height, 2)} m`} />
          <Stat label="Perimeter" value={`${fmt(perimeter(o), 2)} m`} />
        </div>
      </Section>
      <Section title={`Corners (${o.length})`} right={<span className="text-[11px] text-[var(--ink-2)]">metres</span>}>
        <div className="flex flex-col gap-1">
          {o.map((q, i) => (
            <div key={i} className="grid grid-cols-[24px_1fr_1fr_24px] gap-1 items-center">
              <span className="text-[11px] text-[var(--ink-2)]">{i + 1}</span>
              <Num value={q.x} onChange={(v) => v !== undefined && commit('vertex', (d) => { d.building.outline[i].x = v; d.building.dimSource = 'user'; })} unit="x" />
              <Num value={q.y} onChange={(v) => v !== undefined && commit('vertex', (d) => { d.building.outline[i].y = v; d.building.dimSource = 'user'; })} unit="y" />
              <button className="text-[var(--ink-2)] hover:text-[var(--err)]" disabled={o.length <= 3} onClick={() => commit('remove vertex', (d) => void d.building.outline.splice(i, 1))} title="Remove corner">×</button>
            </div>
          ))}
        </div>
        <button className="btn btn-sm mt-2" onClick={() => commit('add vertex', (d) => {
          const a = d.building.outline[d.building.outline.length - 1], b = d.building.outline[0];
          d.building.outline.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
        })}>Add a corner</button>
      </Section>
    </>
  );
}

function ItemProps({ it }: { it: Item }) {
  const commit = useStore((s) => s.commit);
  const space = useSpace();
  const up = (label: string, fn: (x: Item) => void) => commit(label, (d) => fn(d.items.find((i) => i.id === it.id)!));
  const dim = (fn: (x: Item) => void) => up('dimension', (x) => { fn(x); x.dimSource = 'user'; });
  const e = catalogEntry(it.type);
  const m = space.items[it.id];
  const L = it.locked;
  const warns = space.warnings.filter((w) => w.ids.includes(it.id) && w.level !== 'info');
  const zone = useStore.getState().project.zones.find((z) => space.zones.find((zm) => zm.id === z.id) && pointIn(it, z));
  const pic = useThumbs((t) => t.urls[it.type]);
  return (
    <>
      <div className="px-3 pt-3 pb-3 border-b" style={{ borderColor: 'var(--line)' }}>
        <div className="flex gap-3 items-center mb-3">
          <div className="tile-pic shrink-0" style={{ width: 64 }}>{pic && <img src={pic} alt="" />}</div>
          <div className="min-w-0 flex-1">
            <Txt value={it.name} onChange={(v) => up('name', (x) => void (x.name = v))} />
            <div className="mt-1">{it.dimSource === 'unconfirmed' ? <span className="chip chip-warn">typical size, not checked</span> : <span className="chip chip-ok">size confirmed</span>}</div>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Length"><Num value={it.length} onChange={(v) => v && dim((x) => void (x.length = v))} unit="m" min={0.01} disabled={L || !!it.rack} /></Field>
          <Field label="Width"><Num value={it.width} onChange={(v) => v && dim((x) => void (x.width = v))} unit="m" min={0.01} disabled={L || !!it.rack} /></Field>
          <Field label="Height"><Num value={it.height} onChange={(v) => v && dim((x) => void (x.height = v))} unit="m" min={0.01} disabled={L || !!it.rack} /></Field>
        </div>
        {it.dimSource === 'unconfirmed' && (
          <button className="btn mt-2 w-full justify-center" onClick={() => up('confirm', (x) => void (x.dimSource = 'user'))}>I’ve checked these sizes</button>
        )}
        <div className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2">
          <Stat label="Floor space" value={m2(m?.totalFootprint, 2)} sub={it.quantity > 1 ? `${it.quantity} units` : undefined} />
          <Stat label="In zone" value={zone?.name ?? '—'} />
        </div>
        {warns.map((w, i) => <div key={i} className={`mt-2 chip ${w.level === 'error' ? 'chip-err' : 'chip-warn'}`} style={{ whiteSpace: 'normal' }}>{w.message}</div>)}
        {it.rack && <RackFields ids={[it.id]} it={it} />}
        <QuantityRow it={it} />
        <Actions locked={L} />
      </div>
      <details className="more">
        <summary>Position, quantity and clearance</summary>
        <div className="px-3 pb-3 grid grid-cols-2 gap-2">
          <Field label="X (centre)"><Num value={it.x} onChange={(v) => v !== undefined && up('x', (x) => void (x.x = v))} unit="m" disabled={L} /></Field>
          <Field label="Y (centre)"><Num value={it.y} onChange={(v) => v !== undefined && up('y', (x) => void (x.y = v))} unit="m" disabled={L} /></Field>
          <Field label="Rotation"><Num value={it.rotation} onChange={(v) => v !== undefined && up('rot', (x) => void (x.rotation = ((v % 360) + 360) % 360))} unit="°" step={15} disabled={L} /></Field>

          {GATE_TYPES.includes(it.type) && (
            <>
              <Field label="Gate number / label"><Txt value={it.label ?? ''} onChange={(v) => up('gate label', (x) => void (x.label = v || undefined))} /></Field>
              <Field label="Used for">
                <select className="inp" value={it.gateUse ?? ''} onChange={(ev) => up('gate use', (x) => void (x.gateUse = (ev.target.value || undefined) as Item['gateUse']))}>
                  <option value="">Not assigned</option><option value="inbound">Inbound</option><option value="outbound">Outbound</option><option value="both">Inbound and outbound</option>
                </select>
              </Field>
              <div className="col-span-2"><Field label="Serves zone">
                <select className="inp" value={it.gateZoneId ?? ''} onChange={(ev) => up('gate zone', (x) => void (x.gateZoneId = ev.target.value || undefined))}>
                  <option value="">None</option>{useStore.getState().project.zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
                </select>
              </Field></div>
            </>
          )}
          {e?.onWall && <Field label="Sill / base height"><Num value={it.elevation} onChange={(v) => v !== undefined && up('elev', (x) => void (x.elevation = v))} unit="m" min={0} /></Field>}
          <Field label="Clearance each side" hint="Free space needed around it, from your own safety and operations requirements"><Num value={it.clearance} onChange={(v) => up('clearance', (x) => void (x.clearance = v))} unit="m" min={0} placeholder="not set" /></Field>
          <ClearanceMode value={it.clearanceMode} disabled={!it.clearance} onChange={(v) => up('clearance mode', (x) => void (x.clearanceMode = v))} />
          {!it.rack && (e?.storagePositions !== undefined || it.storagePositions !== undefined) && (
            <Field label="Pallet positions"><Num value={it.storagePositions} onChange={(v) => up('positions', (x) => void (x.storagePositions = v === undefined ? undefined : Math.round(v)))} min={0} step={1} dp={0} /></Field>
          )}
          <Field label="Colour"><input type="color" className="h-7 w-full" value={it.color} onChange={(ev) => up('colour', (x) => void (x.color = ev.target.value))} /></Field>
        </div>
        {e?.basis && <div className="text-[12px] text-[var(--ink-2)] px-3 pb-3">Where the size comes from: {e.basis}</div>}
      </details>
      <details className="more">
        <summary>Space details</summary>
        <div className="px-3 pb-3 grid grid-cols-2 gap-3">
          <Stat label="Footprint (each)" value={m2(m?.footprint, 2)} sub={`${fmt(it.length, 2)} × ${fmt(it.width, 2)} m`} />
          <Stat label="With clearance" value={it.clearance ? m2(m?.clearanceEnvelope, 2) : '—'} sub={it.clearance ? `${fmt(it.clearance, 2)} m each side` : 'clearance not set'} />
          <Stat label="Share of building" value={pct((m?.totalFootprint ?? 0) / (space.buildingArea || 1), 2)} />
          <Stat label="Volume" value={`${fmt(it.length * it.width * it.height * it.quantity, 2)} m³`} />
        </div>
        {e?.mobile && <div className="text-[12px] text-[var(--ink-2)] px-3 pb-3">Vehicles are shown for planning yards and docks; they are not counted as fixed floor space.</div>}
      </details>
      <details className="more">
        <summary>Cost {it.unitCost !== undefined ? euro(it.unitCost * it.quantity) : ''}</summary>
        <div className="px-3 pb-3 grid grid-cols-2 gap-2">
          <Field label="Price each (EUR)"><Num value={it.unitCost} onChange={(v) => up('cost', (x) => void (x.unitCost = v))} unit="€" min={0} step={10} dp={2} placeholder="not priced" /></Field>
          <Field label="Where the price comes from">
            <select className="inp" value={it.costSource ?? 'estimate'} onChange={(ev) => up('cost src', (x) => void (x.costSource = ev.target.value as Item['costSource']))}>
              <option value="estimate">My estimate</option>
              <option value="quote">Supplier quote</option>
              <option value="actual">Invoice</option>
            </select>
          </Field>
        </div>
      </details>
      <details className="more">
        <summary>Notes</summary>
        <div className="px-3 pb-3">
          <Txt area value={it.notes} onChange={(v) => up('notes', (x) => void (x.notes = v))} placeholder="Power, installation, approvals…" />
        </div>
      </details>
    </>
  );
}

/** Bays, levels and depth of one or more racks; size and pallet positions follow. */
function RackFields({ ids, it }: { ids: string[]; it: Item }) {
  const setRack = useStore((s) => s.setRack);
  const p = useStore((s) => s.project);
  const r = it.rack!;
  const top = maxLevels(p.building.clearHeight, r.loadHeight, p.inputs.sprinklerGap);
  const set = (patch: Partial<RackSpec>) => setRack(ids, patch);
  const L = it.locked;
  return (
    <div className="mt-3 rounded-[var(--r-md)] p-3 bg-white">
      <div className="flex items-baseline justify-between mb-2"><span className="sec">Racking</span><span className="num font-bold">{fmt((it.storagePositions ?? 0) * ids.length, 0)} pallets</span></div>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Bays"><Num value={r.bays} onChange={(v) => v && set({ bays: Math.round(v) })} min={1} max={60} step={1} dp={0} disabled={L} /></Field>
        <Field label="Levels"><Num value={r.levels} onChange={(v) => v && set({ levels: Math.round(v) })} min={1} max={14} step={1} dp={0} disabled={L} /></Field>
        <Field label="Pallets per bay"><Num value={r.palletsPerBay} onChange={(v) => v && set({ palletsPerBay: Math.round(v) })} min={1} max={4} step={1} dp={0} disabled={L} /></Field>
        <Field label="Load height"><Num value={r.loadHeight} onChange={(v) => v && set({ loadHeight: v })} min={0.3} max={3} step={0.05} unit="m" disabled={L} /></Field>
      </div>
      <div className="seg w-full mt-2">{([1, 2] as const).map((n) => <button key={n} className="flex-1 !px-1" disabled={L} aria-pressed={r.sides === n} onClick={() => set({ sides: n })}>{n === 1 ? 'Single' : 'Back to back'}</button>)}</div>
      <p className="mt-2 text-[12.5px]" style={{ color: r.levels > top ? 'var(--err)' : 'var(--ink-2)' }}>{r.levels > top ? `Too tall: ${top} levels fit under the sprinklers.` : `Up to ${top} levels fit under a ${fmt(p.building.clearHeight, 1)} m clear height.`}</p>
    </div>
  );
}

function pointIn(it: Item, z: Zone) {
  const b = bounds(z.polygon);
  return it.x >= b.minX && it.x <= b.maxX && it.y >= b.minY && it.y <= b.maxY;
}

function ZoneProps({ z }: { z: Zone }) {
  const commit = useStore((s) => s.commit);
  const space = useSpace();
  const zm = space.zones.find((x) => x.id === z.id);
  const up = (label: string, fn: (x: Zone) => void) => commit(label, (d) => fn(d.zones.find((i) => i.id === z.id)!));
  const sides = rectangleSides(z.polygon);
  const bb = bounds(z.polygon);
  const axisAligned = !!sides && z.polygon.every((q) => Math.abs(q.x - bb.minX) < 1e-9 || Math.abs(q.x - bb.maxX) < 1e-9);
  const setRect = (x: number, y: number, w: number, h: number) => up('zone rect', (d) => void (d.polygon = rectPolygon(x + w / 2, y + h / 2, w, h, 0)));
  const L = z.locked;
  const warns = space.warnings.filter((w) => w.ids.includes(z.id) && w.level !== 'info');
  const c = centroid(z.polygon);
  return (
    <>
      <Section title="Zone">
        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2"><Field label="Name"><Txt value={z.name} onChange={(v) => up('name', (x) => void (x.name = v))} /></Field></div>
          <Field label="Type">
            <select className="inp" value={z.kind} onChange={(e) => up('kind', (x) => void (x.kind = e.target.value as Zone['kind']))}>
              {ZONE_TEMPLATES.map((t) => <option key={t.kind} value={t.kind}>{t.name}</option>)}
            </select>
          </Field>
          <Field label="Colour"><input type="color" className="h-7 w-full" value={z.color} onChange={(e) => up('colour', (x) => void (x.color = e.target.value))} /></Field>
          {axisAligned ? (
            <>
              <Field label="X (left)"><Num value={bb.minX} onChange={(v) => v !== undefined && setRect(v, bb.minY, bb.width, bb.height)} unit="m" disabled={L} /></Field>
              <Field label="Y (top)"><Num value={bb.minY} onChange={(v) => v !== undefined && setRect(bb.minX, v, bb.width, bb.height)} unit="m" disabled={L} /></Field>
              <Field label="Length (X)"><Num value={bb.width} onChange={(v) => v && setRect(bb.minX, bb.minY, v, bb.height)} unit="m" min={0.1} disabled={L} /></Field>
              <Field label="Width (Y)"><Num value={bb.height} onChange={(v) => v && setRect(bb.minX, bb.minY, bb.width, v)} unit="m" min={0.1} disabled={L} /></Field>
            </>
          ) : (
            <div className="col-span-2 text-[11px] text-[var(--ink-2)]">{sides ? `Rotated rectangle ${fmt(sides.length, 2)} × ${fmt(sides.width, 2)} m` : 'Irregular shape'}. Drag its corners on the plan, or edit them below. Centroid {fmt(c.x, 2)}, {fmt(c.y, 2)} m.</div>
          )}
          <Field label="Required area" hint="The area you think this zone needs"><Num value={z.requiredArea} onChange={(v) => up('required', (x) => void (x.requiredArea = v))} unit="m²" min={0} placeholder="not set" /></Field>
        </div>
      </Section>
      <Section title="Area">
        <div className="grid grid-cols-2 gap-3">
          <Stat label="Allocated (in building)" value={m2(zm?.inBuilding, 2)} sub={`${fmt(zm?.length, 2)} × ${fmt(zm?.width, 2)} m${zm?.isRectangle ? '' : ' (bounding box)'}`} />
          <Stat label="Share of building" value={pct(zm?.pctOfBuilding, 2)} />
          <Stat label="Required" value={zm?.required !== undefined ? m2(zm.required, 1) : 'not set'} />
          <Stat label="Surplus / shortfall" value={zm?.delta !== undefined ? m2(zm.delta, 1) : '—'} tone={zm?.delta === undefined ? undefined : zm.delta < 0 ? 'err' : 'ok'} />
          <Stat label="Occupied by equipment" value={m2(zm?.occupied, 2)} />
          <Stat label="Equipment clearances" value={m2(zm?.clearance, 2)} />
          <Stat label="Free in zone" value={m2(zm?.free, 2)} />
          <Stat label="Overlap with other zones" value={m2(zm?.overlap, 2)} tone={zm && zm.overlap > 1e-6 ? 'warn' : undefined} />
          {!!zm?.storagePositions && <Stat label="Storage positions" value={fmt(zm.storagePositions, 0)} />}
          {zm && zm.outsideBuilding > 1e-6 && <Stat label="Outside building" value={m2(zm.outsideBuilding, 2)} tone="err" />}
        </div>
        {warns.map((w, i) => <div key={i} className={`mt-2 chip ${w.level === 'error' ? 'chip-err' : 'chip-warn'}`} style={{ whiteSpace: 'normal' }}>{w.message}</div>)}
      </Section>
      {!axisAligned && (
        <Section title={`Corners (${z.polygon.length})`}>
          {z.polygon.map((q, i) => (
            <div key={i} className="grid grid-cols-[24px_1fr_1fr] gap-1 items-center mb-1">
              <span className="text-[11px] text-[var(--ink-2)]">{i + 1}</span>
              <Num value={q.x} onChange={(v) => v !== undefined && up('vertex', (d) => void (d.polygon[i].x = v))} unit="x" disabled={L} />
              <Num value={q.y} onChange={(v) => v !== undefined && up('vertex', (d) => void (d.polygon[i].y = v))} unit="y" disabled={L} />
            </div>
          ))}
        </Section>
      )}
      <Section title="Notes">
        <Txt area value={z.notes} onChange={(v) => up('notes', (x) => void (x.notes = v))} placeholder="Zone annotation" />
        {z.source && <div className="text-[11px] text-[var(--ink-2)] mt-1">Source: {z.source}</div>}
        <Actions locked={L} extra={<button className="btn btn-sm" onClick={() => up('visibility', (x) => void (x.visible = !x.visible))}>{z.visible ? 'Hide' : 'Show'}</button>} />
      </Section>
    </>
  );
}

function ClearanceMode({ value, onChange, disabled }: { value?: Item['clearanceMode']; onChange: (v: Item['clearanceMode']) => void; disabled?: boolean }) {
  return (
    <Field label="Clearance use" hint="Exclusive: nothing else may use it. Shared: may overlap neighbours' shared clearance, like a common aisle.">
      <select className="inp" disabled={disabled} value={value ?? 'exclusive'} onChange={(e) => onChange(e.target.value as Item['clearanceMode'])}>
        <option value="exclusive">Exclusive</option>
        <option value="shared">Shared aisle</option>
      </select>
    </Field>
  );
}

/** Quantity on a single item places that many real objects (bulk layout) instead of changing a label. */
function QuantityRow({ it }: { it: Item }) {
  const req = useStore((s) => s.bulkRequest);
  const [open, setOpenRaw] = useState(req === it.id);
  const setOpen = (v: boolean) => { setOpenRaw(v); if (!v) useStore.getState().setBulkRequest(null); };
  if (req === it.id && !open) setOpenRaw(true);
  const [q, setQ] = useState<number | undefined>(it.quantity > 1 ? it.quantity : undefined);
  if (catalogEntry(it.type)?.onWall) return null;
  return (
    <div className="mt-3 rounded-xl p-3" style={{ background: '#fff' }}>
      {it.quantity > 1 && (
        <p className="text-[12px] mb-2" style={{ color: 'var(--warn)' }}>
          Saved as “{it.quantity} units” but drawn once. Place them to count their floor space.
        </p>
      )}
      {!open ? (
        <div className="flex items-end gap-2">
          <div className="w-24"><Field label="Quantity"><Num value={q ?? 1} onChange={(v) => setQ(v ? Math.max(1, Math.round(v)) : 1)} min={1} max={5000} step={1} dp={0} /></Field></div>
          <button className="btn flex-1 justify-center" onClick={() => setOpen(true)} title="Place several of these in rows and columns">
            {(q ?? 1) > 1 ? `Arrange ${q}…` : 'Bulk layout…'}
          </button>
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between mb-2"><span className="sec">Bulk layout</span><button className="btn btn-sm btn-ghost" onClick={() => setOpen(false)}>Cancel</button></div>
          <BulkPanel item={it} initialQuantity={q && q > 1 ? q : it.quantity > 1 ? it.quantity : 10} onDone={() => setOpen(false)} />
        </>
      )}
    </div>
  );
}

function GroupProps({ g, it }: { g: ItemGroup; it: Item }) {
  const s = useStore();
  const space = useSpace();
  const pic = useThumbs((t) => t.urls[it.type]);
  const members = s.project.items.filter((i) => i.groupId === g.id);
  const unit = (patch: Partial<Item>) => s.updateGroup(g.id, {}, patch);
  const warns = space.warnings.filter((w) => w.level !== 'info' && w.ids.some((id) => members.some((m) => m.id === id)));
  const e = catalogEntry(it.type);
  return (
    <>
      <div className="px-3 pt-3 pb-3 border-b" style={{ borderColor: 'var(--line)' }}>
        <div className="flex gap-3 items-center mb-3">
          <div className="tile-pic shrink-0" style={{ width: 56 }}>{pic && <img src={pic} alt="" />}</div>
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-[15px] truncate">{g.name}</div>
            <div className="text-[12px] text-[var(--ink-2)] num">{members.length} objects placed, {m2(members.length * it.length * it.width, 1)} footprint</div>
          </div>
        </div>
        <div className="sec mb-2">Each unit</div>
        <div className="grid grid-cols-3 gap-2">
          <Field label="Length"><Num value={it.length} onChange={(v) => v && unit({ length: v })} unit="m" min={0.01} disabled={g.locked || !!it.rack} /></Field>
          <Field label="Width"><Num value={it.width} onChange={(v) => v && unit({ width: v })} unit="m" min={0.01} disabled={g.locked} /></Field>
          <Field label="Height"><Num value={it.height} onChange={(v) => v && unit({ height: v })} unit="m" min={0.01} disabled={g.locked} /></Field>
          <Field label="Clearance"><Num value={it.clearance} onChange={(v) => unit({ clearance: v })} unit="m" min={0} placeholder="not set" disabled={g.locked} /></Field>
          <div className="col-span-2"><ClearanceMode value={it.clearanceMode} disabled={!it.clearance || g.locked} onChange={(v) => unit({ clearanceMode: v })} /></div>
          <Field label="Price each"><Num value={it.unitCost} onChange={(v) => unit({ unitCost: v })} unit="€" min={0} step={10} dp={2} placeholder="not priced" /></Field>
          {it.storagePositions !== undefined || catalogEntry(it.type)?.storagePositions !== undefined ? (
            <Field label="Positions each"><Num value={it.storagePositions} onChange={(v) => unit({ storagePositions: v === undefined ? undefined : Math.round(v) })} min={0} step={1} dp={0} /></Field>
          ) : <div />}
        </div>
        {it.rack && <RackFields ids={members.map((m) => m.id)} it={it} />}
        {it.dimSource === 'unconfirmed' && <button className="btn mt-2 w-full justify-center" onClick={() => unit({ dimSource: 'user' })}>I’ve checked this size</button>}
        {warns.map((w, i) => <div key={i} className={`mt-2 chip ${w.level === 'error' ? 'chip-err' : 'chip-warn'}`} style={{ whiteSpace: 'normal' }}>{w.message}</div>)}
        <div className="flex flex-wrap gap-1.5 mt-3">
          <button className="btn btn-sm" onClick={s.toggleLockSelection}>{g.locked ? 'Unlock' : 'Lock'}</button>
          <button className="btn btn-sm" onClick={s.duplicateSelection}>Duplicate</button>
          <button className="btn btn-sm" onClick={() => s.rotateSelection(90)} disabled={g.locked}>Rotate 90°</button>
          <button className="btn btn-sm" onClick={s.ungroupSelection} title="Keep the objects, drop the arrangement">Ungroup</button>
          <button className="btn btn-sm" style={{ color: 'var(--err)' }} onClick={s.deleteSelection} disabled={g.locked}>Delete all</button>
        </div>
        {e?.basis && <div className="text-[12px] text-[var(--ink-2)] mt-2">Size basis: {e.basis}</div>}
      </div>
      <div className="px-3 py-3">
        <div className="sec mb-2">Arrangement</div>
        {g.locked ? <p className="text-[12.5px] text-[var(--ink-2)]">Unlock to change the arrangement.</p> : <BulkPanel item={it} group={g} />}
      </div>
    </>
  );
}
