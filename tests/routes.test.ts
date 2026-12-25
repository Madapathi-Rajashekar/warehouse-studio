import { describe, expect, it } from 'vitest';
import { newItem, newProject } from '@/lib/model/factory';
import { computeSpace } from '@/lib/calc/space';
import { lineSegments, routeMarks } from '@/lib/model/routes';
import { CATALOG } from '@/lib/model/catalog';
import { makeGroupFromItem } from '@/lib/model/groups';
import { DEFAULT_LAYOUT } from '@/lib/calc/bulk';

describe('roads and routes', () => {
  it('the library has six route pieces on their own shelf', () => {
    expect(CATALOG.filter((c) => c.shelf === 'routes').map((c) => c.route)).toEqual(['road', 'forklift', 'walkway', 'zebra', 'corner', 'junction']);
  });

  it('routes count as circulation, not equipment', () => {
    const p = newProject({ length: 40, width: 25 });
    p.items.push(newItem('road', { x: 20, y: 20 }));
    const r = computeSpace(p);
    expect(r.routeArea).toBeCloseTo(60, 6);
    expect(r.occupied).toBe(0);
    expect(r.equipmentCount).toBe(0);
    expect(r.openFloor).toBeCloseTo(1000, 6);
  });

  it('equipment standing on a route is reported; a forklift on it is fine', () => {
    const p = newProject({ length: 40, width: 25 });
    p.items.push(newItem('forklift-route', { x: 20, y: 12 }), newItem('pallet-rack', { x: 20, y: 12 }), newItem('forklift', { x: 17, y: 12 }));
    const w = computeSpace(p).warnings.filter((x) => x.message.includes('block it'));
    expect(w).toHaveLength(1);
    expect(w[0].message).toContain('Pallet rack, single run');
  });

  it('a bulk arrangement on a route is reported once, not once per unit', () => {
    const p = newProject({ length: 40, width: 25 });
    p.items.push(newItem('road', { x: 20, y: 5 }));
    const unit = newItem('shelving-rack', { x: 16, y: 4 });
    p.items.push(unit);
    makeGroupFromItem(p, unit.id, { ...DEFAULT_LAYOUT, quantity: 10, columns: 5 });
    const w = computeSpace(p).warnings.filter((x) => x.message.includes('block it'));
    expect(w).toHaveLength(1);
    expect(w[0].message).toMatch(/unit\(s\) of “10 × Pick shelving/);
  });

  it('roads can be laid end to end with bulk layout (no gaps)', () => {
    const p = newProject({ length: 100, width: 25 });
    const road = newItem('road', { x: 5, y: 12 });
    p.items.push(road);
    makeGroupFromItem(p, road.id, { ...DEFAULT_LAYOUT, quantity: 8, columns: 8, spacingX: 0, spacingY: 0 });
    expect(computeSpace(p).routeArea).toBeCloseTo(8 * 60, 6);
  });

  it('every piece has markings that stay inside its footprint', () => {
    for (const c of CATALOG.filter((x) => x.route)) {
      for (const m of routeMarks(c.route!, c.length, c.width)) {
        const pts = m.kind === 'rect' ? [{ x: m.x - m.w / 2, y: m.y - m.h / 2 }, { x: m.x + m.w / 2, y: m.y + m.h / 2 }] : m.pts;
        for (const q of pts) {
          expect(Math.abs(q.x)).toBeLessThanOrEqual(c.length / 2 + 1e-9);
          expect(Math.abs(q.y)).toBeLessThanOrEqual(c.width / 2 + 1e-9);
        }
      }
    }
  });

  it('dashed lines alternate marks and gaps', () => {
    const segs = lineSegments([{ x: 0, y: 0 }, { x: 10, y: 0 }], [1.5, 1.5]);
    expect(segs).toHaveLength(4);
    expect(segs[1][0].x).toBeCloseTo(3);
  });
});
