import { describe, expect, it } from 'vitest';
import { block24, block34 } from './helpers';
import { newItem, newProject, newZone } from '@/lib/model/factory';
import { computeSpace } from '@/lib/calc/space';
import { rectFromCorner } from '@/lib/geometry/polygon';

describe('space report', () => {
  it('100 × 60 building with a 20 × 15 workshop', () => {
    const p = newProject({ length: 100, width: 60 });
    p.zones.push(newZone('packing', rectFromCorner(10, 10, 20, 15)));
    const r = computeSpace(p);
    expect(r.buildingArea).toBe(6000);
    expect(r.allocated).toBeCloseTo(300, 9);
    expect(r.unallocated).toBeCloseTo(5700, 9);
    expect(r.zones[0].pctOfBuilding).toBeCloseTo(0.05, 9);
    expect(r.zones[0].length).toBeCloseTo(20); expect(r.zones[0].width).toBeCloseTo(15);
  });

  it('overlapping zones are counted once and warned about', () => {
    const p = newProject({ length: 100, width: 60 });
    p.zones.push(newZone('packing', rectFromCorner(0, 0, 20, 10)), newZone('qc', rectFromCorner(10, 0, 20, 10)));
    const r = computeSpace(p);
    expect(r.allocatedSum).toBeCloseTo(400, 9);
    expect(r.allocated).toBeCloseTo(300, 9);
    expect(r.doubleCounted).toBeCloseTo(100, 9);
    expect(r.warnings.some((w) => w.message.includes('overlap by 100.00'))).toBe(true);
  });

  it('zones outside the building are excluded and flagged', () => {
    const p = newProject({ length: 10, width: 10 });
    p.zones.push(newZone('storage', rectFromCorner(5, 5, 10, 10)));
    const r = computeSpace(p);
    expect(r.zones[0].inBuilding).toBeCloseTo(25, 9);
    expect(r.zones[0].outsideBuilding).toBeCloseTo(75, 9);
    expect(r.warnings.some((w) => w.level === 'error')).toBe(true);
  });

  it('changing building dimensions updates free space', () => {
    const p = newProject({ length: 100, width: 60 });
    p.zones.push(newZone('packing', rectFromCorner(0, 0, 20, 15)));
    p.building.outline = rectFromCorner(0, 0, 120, 60);
    const r = computeSpace(p);
    expect(r.buildingArea).toBe(7200);
    expect(r.unallocated).toBeCloseTo(6900, 9);
  });

  it('item footprints, clearances and overlaps', () => {
    const p = newProject({ length: 50, width: 50 });
    const a = block34({ x: 10, y: 10 }); // 3 × 4
    const b = block34({ x: 10, y: 10 });
    a.clearance = 1; b.x = 20; b.clearance = 0;
    p.items.push(a, b);
    let r = computeSpace(p);
    expect(r.occupied).toBeCloseTo(24, 9);
    expect(r.clearance).toBeCloseTo(5 * 6 - 12, 9);
    b.x = 11; // overlaps a by 2 × 4
    r = computeSpace(p);
    expect(r.occupied).toBeCloseTo(16, 9);
    expect(r.warnings.some((w) => w.message.includes('overlap by 8.00'))).toBe(true);
  });

  it('wall openings do not occupy floor area', () => {
    const p = newProject({ length: 20, width: 20 });
    p.items.push(newItem('gate-bridge', { x: 10, y: 0 }));
    expect(computeSpace(p).occupied).toBe(0);
  });

  it('required area delta', () => {
    const p = newProject({ length: 100, width: 60 });
    const z = newZone('packing', rectFromCorner(0, 0, 20, 15)); z.requiredArea = 674.4;
    p.zones.push(z);
    const r = computeSpace(p);
    expect(r.zones[0].delta).toBeCloseTo(300 - 674.4, 6);
  });
});
