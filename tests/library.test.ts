import { describe, expect, it } from 'vitest';
import { block24, block34 } from './helpers';
import { newItem, newProject, newZone } from '@/lib/model/factory';
import { makeAsset, placeAsset } from '@/lib/model/library';
import { rectFromCorner } from '@/lib/geometry/polygon';
import type { EntityRef } from '@/lib/model/types';

function station() {
  const p = newProject({ length: 40, width: 25 });
  const bench = block24({ x: 10, y: 10 });
  bench.length = 2; bench.width = 1; bench.rotation = 90; bench.clearance = 0.8; bench.color = '#123456'; bench.notes = 'Bench A';
  const stand = block24({ x: 12, y: 10 });
  stand.length = 1; stand.width = 1; stand.locked = true; stand.groupId = 'grp_old';
  p.items.push(bench, stand);
  p.walls.push({ id: 'wall_1', a: { x: 9, y: 12 }, b: { x: 13, y: 12 }, thickness: 0.1, height: 2.5, color: '#ccc', locked: true });
  p.zones.push(newZone('packing', rectFromCorner(8, 8, 6, 5)));
  const refs: EntityRef[] = [{ kind: 'item', id: bench.id }, { kind: 'item', id: stand.id }, { kind: 'wall', id: 'wall_1' }, { kind: 'zone', id: p.zones[0].id }];
  return { p, bench, stand, refs };
}

describe('My library assets', () => {
  it('saves sizes, rotation, clearance, colour and notes relative to the centre', () => {
    const { p, refs } = station();
    const a = makeAsset(p, refs, 'Packing cell')!;
    expect(a.name).toBe('Packing cell');
    expect(a.items).toHaveLength(2);
    expect(a.walls).toHaveLength(1);
    expect(a.zones).toHaveLength(1);
    // The zone 8..14 × 8..13 is the outer bound, so the centre is (11, 10.5).
    expect(a.size).toEqual({ length: 6, width: 5 });
    expect(a.items[0]).toMatchObject({ x: -1, y: -0.5, rotation: 90, clearance: 0.8, color: '#123456', notes: 'Bench A' });
    expect(a.walls[0].a).toEqual({ x: -2, y: 1.5 });
    expect('id' in a.items[0] || 'groupId' in a.items[0] || 'locked' in a.items[0]).toBe(false);
  });

  it('places a copy with fresh ids, unlocked, grouped, at the drop point', () => {
    const { p, refs } = station();
    const a = makeAsset(p, refs, 'Packing cell')!;
    const q = newProject({ length: 60, width: 40 });
    const out = placeAsset(q, a, { x: 30, y: 20 });
    expect(out).toHaveLength(4);
    expect(q.items).toHaveLength(2);
    expect(new Set(q.items.map((i) => i.id)).size).toBe(2);
    expect(q.items.every((i) => !p.items.some((o) => o.id === i.id))).toBe(true);
    expect(q.items[0].groupId).toBeDefined();
    expect(q.items[0].groupId).toBe(q.items[1].groupId);
    expect(q.items[0].groupId).not.toBe('grp_old');
    expect(q.items.every((i) => !i.locked) && q.walls.every((w) => !w.locked)).toBe(true);
    expect(q.items[0]).toMatchObject({ x: 29, y: 19.5 });
    expect(q.walls[0].a).toEqual({ x: 28, y: 21.5 });
    // Placing twice gives two independent assemblies.
    placeAsset(q, a, { x: 10, y: 10 });
    expect(new Set(q.items.map((i) => i.groupId)).size).toBe(2);
  });

  it('a single object is not grouped and keeps its own name by default', () => {
    const { p, bench } = station();
    const a = makeAsset(p, [{ kind: 'item', id: bench.id }], '')!;
    expect(a.name).toBe(bench.name);
    const q = newProject();
    placeAsset(q, a, { x: 5, y: 5 });
    expect(q.items[0].groupId).toBeUndefined();
  });

  it('nothing saveable selected gives no asset', () => {
    const { p } = station();
    expect(makeAsset(p, [{ kind: 'building', id: 'building' }], 'x')).toBeUndefined();
  });
});
