import { describe, expect, it } from 'vitest';
import { block24, block34 } from './helpers';
import { newItem, newProject, newZone, normaliseProject } from '@/lib/model/factory';
import { arrange, DEFAULT_LAYOUT } from '@/lib/calc/bulk';
import { applyGroup, makeGroupFromItem, reanchorGroups, rotateGroup } from '@/lib/model/groups';
import { computeSpace } from '@/lib/calc/space';
import { derive } from '@/store/derived';
import { rectFromCorner } from '@/lib/geometry/polygon';
import type { BulkLayout } from '@/lib/model/types';

const unit = { length: 1.9, width: 0.7 };
const L = (o: Partial<BulkLayout>): BulkLayout => ({ ...DEFAULT_LAYOUT, ...o });

describe('bulk arrangement', () => {
  it('places exactly the requested number in rows and columns', () => {
    const r = arrange(unit, L({ quantity: 100, columns: 10, spacingX: 0.3, spacingY: 0.5 }), { x: 0, y: 0 }, 0);
    expect(r.slots).toHaveLength(100);
    expect(r.placed).toBe(100);
    expect(r.rows).toBe(10);
    expect(r.requiredWidth).toBeCloseTo(10 * 1.9 + 9 * 0.3, 9);
    expect(r.requiredDepth).toBeCloseTo(10 * 0.7 + 9 * 0.5, 9);
    expect(r.equipmentArea).toBeCloseTo(100 * 1.9 * 0.7, 9);
    // Physical footprint + gaps + aisles = arrangement area (no double counting).
    expect(r.equipmentArea + r.gapArea + r.aisleArea).toBeCloseTo(r.arrangementArea, 9);
  });

  it('orientation 90° swaps the cell and rotates every unit', () => {
    const r = arrange(unit, L({ quantity: 4, columns: 4, orientation: 90, spacingX: 0 }), { x: 0, y: 0 }, 0);
    expect(r.cellW).toBeCloseTo(0.7);
    expect(r.requiredWidth).toBeCloseTo(4 * 0.7, 9);
    expect(r.slots.every((s) => s.rotation === 90)).toBe(true);
  });

  it('cross aisles replace the row gap after every N rows', () => {
    const r = arrange(unit, L({ quantity: 40, columns: 10, spacingY: 0.2, aisleWidth: 3, aisleEvery: 2 }), { x: 0, y: 0 }, 0);
    // 4 rows → gaps after rows 1 (aisle), 2 (0.2), 3 (aisle is after row index 1 and 3; row 3 is the last)
    expect(r.rows).toBe(4);
    expect(r.requiredDepth).toBeCloseTo(4 * 0.7 + 0.2 + 3 + 0.2, 9);
    expect(r.aisleArea).toBeCloseTo(3 * r.requiredWidth, 9);
    expect(r.slots[20].y - r.slots[10].y).toBeCloseTo(0.7 + 3, 9);
  });

  it('automatic columns fill the zone width', () => {
    const zone = rectFromCorner(0, 0, 10, 50);
    const r = arrange(unit, L({ quantity: 20, columns: 0, spacingX: 0.5 }), { x: 0, y: 0 }, 0, { zone });
    expect(r.columns).toBe(Math.floor((10 + 0.5) / (1.9 + 0.5)));
  });

  it('fit within zone never shrinks units or gaps and reports overflow', () => {
    const zone = rectFromCorner(0, 0, 10, 3);
    const r = arrange(unit, L({ quantity: 100, spacingX: 0.3, spacingY: 0.5, fitWithinZone: true }), { x: 0, y: 0 }, 0, { zone });
    expect(r.requested).toBe(100);
    expect(r.placed).toBe(r.columns * 2); // two rows of 0.7 + 0.5 gap fit in 3 m, a third (3.1 m) does not
    expect(r.overflow).toBe(100 - r.placed);
    expect(r.cellW).toBe(1.9);
    expect(r.warnings.some((w) => w.message.includes('do not fit'))).toBe(true);
  });

  it('without fit within zone everything is placed and the excess is flagged', () => {
    const zone = rectFromCorner(0, 0, 10, 3);
    const r = arrange(unit, L({ quantity: 30, fitWithinZone: false }), { x: 0, y: 0 }, 0, { zone });
    expect(r.placed).toBe(30);
    expect(r.warnings.some((w) => w.level === 'error' && w.message.includes('stick out'))).toBe(true);
  });

  it('warns when spacing is smaller than exclusive or shared clearance', () => {
    const ex = arrange({ ...unit, clearance: 0.5 }, L({ quantity: 4, columns: 2, spacingX: 0.6, spacingY: 2 }), { x: 0, y: 0 }, 0);
    expect(ex.warnings.some((w) => w.message.includes('twice'))).toBe(true);
    const sh = arrange({ ...unit, clearance: 0.5, clearanceMode: 'shared' }, L({ quantity: 4, columns: 2, spacingX: 0.6, spacingY: 2 }), { x: 0, y: 0 }, 0);
    expect(sh.warnings).toHaveLength(0);
  });
});

describe('bulk groups in a project', () => {
  const setup = (qty = 100) => {
    const p = newProject({ length: 40, width: 25, clearHeight: 6 });
    const it = newItem('long-trolley', { x: 5, y: 5 });
    p.items.push(it);
    const gid = makeGroupFromItem(p, it.id, L({ quantity: qty, columns: 10, spacingX: 0.3, spacingY: 0.4 }))!;
    return { p, gid, firstId: it.id };
  };

  it('creates real objects with quantity 1, keeping the original as the first unit', () => {
    const { p, gid, firstId } = setup();
    const m = p.items.filter((i) => i.groupId === gid);
    expect(m).toHaveLength(100);
    expect(m.every((i) => i.quantity === 1)).toBe(true);
    expect(m[0].id).toBe(firstId);
  });

  it('counts placed units exactly once in area and storage', () => {
    const { p } = setup();
    const r = computeSpace(p);
    expect(r.occupied).toBeCloseTo(100 * 1.9 * 0.7, 6);
    expect(r.equipmentCount).toBe(100);
    expect(r.legacyQuantityItems).toBe(0);
  });

  it('changing the quantity adds or removes units and keeps existing ids', () => {
    const { p, gid } = setup();
    const before = p.items.filter((i) => i.groupId === gid).map((i) => i.id);
    p.groups[0].layout.quantity = 120;
    applyGroup(p, gid);
    const up = p.items.filter((i) => i.groupId === gid);
    expect(up).toHaveLength(120);
    expect(up.slice(0, 100).map((i) => i.id)).toEqual(before);
    p.groups[0].layout.quantity = 30;
    applyGroup(p, gid);
    expect(p.items.filter((i) => i.groupId === gid).map((i) => i.id)).toEqual(before.slice(0, 30));
  });

  it('rotating a group turns it around its centre', () => {
    const { p, gid } = setup(20);
    const cx = (ids: { x: number }[]) => ids.reduce((s, i) => s + i.x, 0) / ids.length;
    const cy = (ids: { y: number }[]) => ids.reduce((s, i) => s + i.y, 0) / ids.length;
    const m0 = p.items.filter((i) => i.groupId === gid);
    const c0 = { x: cx(m0), y: cy(m0) };
    rotateGroup(p, gid, 90);
    const m1 = p.items.filter((i) => i.groupId === gid);
    expect(m1.every((i) => i.rotation === 90)).toBe(true);
    expect(cx(m1)).toBeCloseTo(c0.x, 6);
    expect(cy(m1)).toBeCloseTo(c0.y, 6);
  });

  it('stations from bulk units are counted once each; legacy quantity still counts', () => {
    const p = newProject({ length: 60, width: 40 });
    const bench = newItem('packing-bench', { x: 5, y: 5 });
    p.items.push(bench);
    makeGroupFromItem(p, bench.id, L({ quantity: 6, columns: 3, spacingX: 1, spacingY: 1 }));
    const legacy = newItem('qc-station', { x: 40, y: 30 });
    legacy.quantity = 3;
    p.items.push(legacy);
    const st = derive(p).facts.stations;
    expect(st.packing).toBe(6);
    expect(st.qc).toBe(3);
    const r = computeSpace(p);
    expect(r.legacyQuantityItems).toBe(1);
    expect(r.warnings.some((w) => w.kind === 'assumption' && w.message.includes('drawn once'))).toBe(true);
    expect(derive(p).plan.processes.find((x) => x.key === 'pack')!.stationsDrawn).toBe(6);
  });

  it('fit within zone places only what fits in a small zone', () => {
    const p = newProject({ length: 40, width: 25 });
    const z = newZone('storage', rectFromCorner(2, 2, 8, 4));
    p.zones.push(z);
    const it = newItem('long-trolley', { x: 3, y: 3 });
    p.items.push(it);
    makeGroupFromItem(p, it.id, L({ quantity: 100, spacingX: 0.3, spacingY: 0.4, zoneId: z.id, fitWithinZone: true }));
    const placed = p.items.filter((i) => i.groupId);
    expect(placed.length).toBeGreaterThan(0);
    expect(placed.length).toBeLessThan(100);
    // Every placed unit is fully inside the zone and keeps its catalogue size.
    for (const i of placed) {
      expect(i.length).toBe(1.9);
      expect(i.x - 0.95).toBeGreaterThanOrEqual(2 - 1e-9);
      expect(i.x + 0.95).toBeLessThanOrEqual(10 + 1e-9);
    }
  });

  it('survives a save / load round trip', () => {
    const { p, gid } = setup(50);
    p.annotations.push({ id: 'a1', kind: 'text', x: 3, y: 3, width: 4, height: 1, rotation: 0, fill: '', stroke: '', strokeWidth: 0, opacity: 1, text: 'Van park', fontSize: 0.8, textColor: '#000', align: 'center', background: '#ffffff', locked: false, z: 0 });
    const back = normaliseProject(JSON.parse(JSON.stringify(p)));
    expect(back.groups).toHaveLength(1);
    expect(back.items.filter((i) => i.groupId === gid)).toHaveLength(50);
    expect(back.annotations[0].text).toBe('Van park');
  });

  it('files saved before bulk layout load with empty groups and annotations', () => {
    const p = newProject();
    const raw = JSON.parse(JSON.stringify(p));
    delete raw.groups; delete raw.annotations; delete raw.assets;
    const back = normaliseProject(raw);
    expect(back.groups).toEqual([]);
    expect(back.annotations).toEqual([]);
    expect(back.assets).toEqual([]);
  });

  it('decorative annotations do not change any space figure', () => {
    const { p } = setup(20);
    const before = computeSpace(p);
    p.annotations.push({ id: 'r', kind: 'rect', x: 10, y: 10, width: 8, height: 8, rotation: 0, fill: '#000', stroke: '#000', strokeWidth: 0.1, opacity: 1, locked: false, z: 0 });
    const after = computeSpace(p);
    expect(after.occupied).toBe(before.occupied);
    expect(after.allocated).toBe(before.allocated);
    expect(after.openFloor).toBe(before.openFloor);
    expect(after.warnings.length).toBe(before.warnings.length);
  });

  it('computes the space report for 600 trolleys quickly', () => {
    const p = newProject({ length: 100, width: 60 });
    const it = newItem('long-trolley', { x: 2, y: 2 });
    p.items.push(it);
    makeGroupFromItem(p, it.id, L({ quantity: 600, columns: 40, spacingX: 0.2, spacingY: 0.3, aisleWidth: 3, aisleEvery: 2 }));
    const t = performance.now();
    const r = computeSpace(p);
    const ms = performance.now() - t;
    expect(r.equipmentCount).toBe(600);
    expect(r.occupied).toBeCloseTo(600 * 1.33, 4);
    expect(ms).toBeLessThan(1500);
    console.log(`computeSpace with 600 trolleys: ${ms.toFixed(0)} ms`);
  });
});

describe('clearance conflicts', () => {
  const two = (mode?: 'shared' | 'exclusive') => {
    const p = newProject({ length: 30, width: 20 });
    const a = block34({ x: 5, y: 5 });
    const b = block34({ x: 9.5, y: 5 }); // 1.5 m gap between 3 m-long footprints
    a.clearance = 1; b.clearance = 1;
    a.clearanceMode = mode; b.clearanceMode = mode;
    p.items.push(a, b);
    return computeSpace(p);
  };
  it('overlapping exclusive clearances are reported (no longer "all clear")', () => {
    const r = two();
    expect(r.warnings.some((w) => w.kind === 'geometry' && w.message.includes('Clearance areas'))).toBe(true);
  });
  it('overlapping shared aisle clearances are allowed and counted once', () => {
    const r = two('shared');
    expect(r.warnings.some((w) => w.message.includes('Clearance areas'))).toBe(false);
    // Two 5 × 6 envelopes minus footprints, overlapping by 0.5 × 6: counted once.
    expect(r.clearance).toBeCloseTo(2 * (5 * 6 - 12) - 0.5 * 6, 6);
  });
});

describe('moving a zone-fitted arrangement', () => {
  it('releases the zone so later edits keep every unit', async () => {
    const { moveEntities } = await import('@/store/project');
    const p = newProject({ length: 40, width: 25 });
    const z = newZone('storage', rectFromCorner(18, 1, 21, 11));
    p.zones.push(z);
    const it = newItem('long-trolley', { x: 20, y: 3 });
    p.items.push(it);
    const gid = makeGroupFromItem(p, it.id, L({ quantity: 100, orientation: 90, spacingX: 0.3, spacingY: 0.3, zoneId: z.id, fitWithinZone: true }))!;
    expect(p.items.filter((i) => i.groupId === gid)).toHaveLength(100);
    moveEntities(p, p.items.filter((i) => i.groupId === gid).map((i) => ({ kind: 'item' as const, id: i.id })), -3, 12);
    expect(p.groups[0].layout.zoneId).toBeUndefined();
    expect(p.groups[0].layout.columns).toBe(21);
    // Centre of the arrangement's full rectangle (the last row is only partly filled).
    const centre = () => {
      const g = p.groups[0];
      const r = arrange({ length: 1.9, width: 0.7 }, g.layout, { x: g.x, y: g.y }, g.rotation);
      return { x: r.outline.reduce((a, q) => a + q.x, 0) / 4, y: r.outline.reduce((a, q) => a + q.y, 0) / 4 };
    };
    const c0 = centre();
    rotateGroup(p, gid, 90);
    const c1 = centre();
    expect(c1.x).toBeCloseTo(c0.x, 6);
    expect(c1.y).toBeCloseTo(c0.y, 6);
    expect(p.items.filter((i) => i.groupId === gid)).toHaveLength(100);
  });
});

describe('drifted arrangement anchors', () => {
  it('moves the anchor back to its units so a later edit keeps them in place', () => {
    const p = newProject({ length: 40, width: 25, clearHeight: 6 });
    const it = newItem('floor-stack', { x: 10, y: 5 });
    p.items.push(it);
    const gid = makeGroupFromItem(p, it.id, L({ quantity: 6, columns: 3, spacingX: 0.3, spacingY: 0.3 }))!;
    const before = p.items.filter((i) => i.groupId === gid).map((i) => ({ x: i.x, y: i.y }));
    const g = p.groups.find((x) => x.id === gid)!;
    // What a 3D drag used to leave behind: the offset added once per pointer move.
    g.x -= 8044;
    g.y -= 21076;
    expect(reanchorGroups(p)).toBe(1);
    applyGroup(p, gid);
    const after = p.items.filter((i) => i.groupId === gid).map((i) => ({ x: i.x, y: i.y }));
    after.forEach((q, k) => {
      expect(q.x).toBeCloseTo(before[k].x);
      expect(q.y).toBeCloseTo(before[k].y);
    });
    expect(reanchorGroups(p)).toBe(0);
  });
});
