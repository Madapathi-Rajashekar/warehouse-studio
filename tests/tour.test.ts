import { describe, expect, it } from 'vitest';
import { newItem, newProject, newZone } from '@/lib/model/factory';
import { rectFromCorner, pointInPolygon } from '@/lib/geometry/polygon';
import { tourStops } from '@/components/view3d/Live';
import { PROCESS_FLOW, processFlow } from '@/lib/model/flow';
import { pathLength, pointAlong, roadSegments, vehiclePose, vehicleRoute, yardRect } from '@/lib/model/drive';
import type { Item } from '@/lib/model/types';

describe('guided tour', () => {
  const setup = () => {
    const p = newProject({ length: 40, width: 25, clearHeight: 6 });
    const door = newItem('door', { x: 20, y: 25 }); // on the bottom wall
    p.items.push(door);
    p.zones.push(newZone('storage', rectFromCorner(20, 2, 15, 8)), newZone('packing', rectFromCorner(2, 2, 15, 10)), newZone('staff', rectFromCorner(2, 15, 8, 8)));
    return p;
  };
  it('starts outside the front door, walks through it and ends above the site', () => {
    const all = tourStops(setup());
    expect(all[0].caption).toBe('Site overview');
    expect(all[0].pos.y).toBeGreaterThan(10); // a high, wide view first
    const stops = all.slice(1);
    expect(stops[0].caption).toBe('Front door');
    expect(stops[0].pos.z).toBeGreaterThan(25); // outside the bottom wall
    expect(stops[1].caption).toBe('Entering the building');
    expect(stops[2].caption).toBe('Inside');
    expect(pointInPolygon({ x: stops[2].pos.x, y: stops[2].pos.z }, rectFromCorner(0, 0, 40, 25))).toBe(true);
    expect(stops[stops.length - 1].caption).toBe('Whole site');
  });
  it('always follows the goods flow, numbering every step and flagging missing ones', () => {
    const stops = tourStops(setup()).slice(4, -1);
    expect(stops.map((s) => s.caption)).toEqual(PROCESS_FLOW.map((d, k) => `${k + 1}. ${d.caption}`));
    const packing = stops.find((s) => s.caption.includes('Packing'))!;
    expect(packing.sub).not.toContain('Not in this layout');
    expect(stops.find((s) => s.caption.includes('Receiving'))!.sub).toContain('Not in this layout');
  });
  it('finds a step from its equipment when no zone is drawn', () => {
    const p = setup();
    p.zones = [];
    p.items.push(newItem('packing-bench', { x: 30, y: 18 }), newItem('qc-station', { x: 10, y: 20 }));
    const flow = processFlow(p);
    expect(flow.find((s) => s.key === 'packing')!.source).toEqual({ kind: 'items', count: 1 });
    const at = flow.find((s) => s.key === 'qc')!.at!;
    expect(at.x).toBeCloseTo(10);
    expect(at.y).toBeCloseTo(20);
  });
  it('opens on the logo on the outside wall nearest the front door', () => {
    const p = setup();
    const logo = (x: number, y: number) => ({ id: `ann_${x}`, kind: 'logo' as const, x, y, width: 6, height: 6, rotation: 0, fill: 'transparent', stroke: 'transparent', strokeWidth: 0, opacity: 1, cornerRadius: 0, locked: false, z: 0, placement: 'wall' as const, elevation: 4 });
    p.annotations.push(logo(38, 1), logo(22, 24)); // north wall far away; bottom wall beside the door
    const stops = tourStops(p).slice(1);
    expect(stops[0].caption).toBe('Arriving at the building');
    expect(stops[0].look.x).toBeCloseTo(22);
    expect(stops[0].look.z).toBeCloseTo(25);
    expect(stops[0].look.y).toBeCloseTo(7);
    expect(stops[0].pos.z).toBeGreaterThan(25); // outside, facing the wall
    expect(stops[1].caption).toBe('Front door');
  });
  it('starts at the longest wall when no door is placed', () => {
    const p = setup();
    p.items = [];
    expect(tourStops(p)[1].sub).toContain('No door placed');
  });
});

describe('vehicles drive on roads only', () => {
  // Building 0..40 × 0..25; a road runs north–south 15 m west of it and turns east along the south side.
  const setup = () => {
    const p = newProject({ length: 40, width: 25, clearHeight: 6 });
    const road = (x: number, y: number, length: number, rotation: number): Item => ({ ...newItem('road', { x, y }), length, width: 6, rotation });
    p.items.push(road(-15, 10, 40, 90), { ...newItem('road-corner', { x: -15, y: 33 }), length: 6, width: 6, rotation: 180 }, road(10, 33, 44, 0));
    const truck: Item = { ...newItem('truck', { x: -5.5, y: 12 }), rotation: 180 }; // backed onto the west wall, cab facing west
    p.items.push(truck);
    return { p, truck };
  };
  const onRoad = (pt: { x: number; y: number }, items: Item[]) =>
    roadSegments(items).some((s) => {
      const dx = pt.x - s.c.x, dy = pt.y - s.c.y;
      return Math.abs(dx * s.u.x + dy * s.u.y) <= s.hl + s.hw + 0.01 && Math.abs(-dx * s.u.y + dy * s.u.x) <= s.hw + 0.01;
    });

  it('joins the nearest road straight out of the dock, then stays on the roads to a dead end', () => {
    const { p, truck } = setup();
    const r = vehicleRoute(truck, roadSegments(p.items), yardRect(p.building.outline));
    expect(r.onRoads).toBe(true);
    expect(r.path[1].x).toBeCloseTo(-15);
    expect(r.path[1].y).toBeCloseTo(12);
    expect(r.connector).toBeCloseTo(9.5);
    // Nearest dead end is the north end of the west road (10 − 20 = −10).
    expect(r.path[r.path.length - 1].y).toBeCloseTo(-10);
    const L = pathLength(r.path);
    for (let d = r.connector; d <= L; d += 0.5) expect(onRoad(pointAlong(r.path, d).p, p.items)).toBe(true);
  });
  it('turns corners into the next road when that is the way out', () => {
    const { p, truck } = setup();
    // Short west road (y 20..30), long south road (x −12..60): from the south road the way out is round the corner.
    const items = [{ ...p.items[0], length: 10, y: 25 }, p.items[1], { ...p.items[2], length: 72, x: 24 }];
    const r = vehicleRoute({ ...truck, x: -5, y: 26, rotation: 90 }, roadSegments(items), yardRect(p.building.outline));
    expect(r.path[1].x).toBeCloseTo(-5);
    expect(r.path[1].y).toBeCloseTo(33);
    expect(r.path.some((q) => Math.abs(q.x + 15) < 0.01 && Math.abs(q.y - 33) < 0.01)).toBe(true);
    expect(r.path[r.path.length - 1].y).toBeCloseTo(20);
  });
  it('every pose of the cycle is on the dock leg or on a road, never on the grass', () => {
    const { p, truck } = setup();
    const r = vehicleRoute(truck, roadSegments(p.items), yardRect(p.building.outline));
    for (let t = 0; t < 120; t += 0.25) {
      const s = vehiclePose(r, t);
      if (!s.visible) continue;
      const onDock = Math.abs(s.p.y - truck.y) < 0.01 && s.p.x <= truck.x + 0.01 && s.p.x >= -15 - 0.01;
      expect(onDock || onRoad(s.p, p.items)).toBe(true);
    }
  });
  it('without a road in reach it stays on the paved yard', () => {
    const { p, truck } = setup();
    const yard = yardRect(p.building.outline);
    const r = vehicleRoute(truck, [], yard);
    expect(r.onRoads).toBe(false);
    const far = r.path[1];
    expect(far.x - truck.length / 2).toBeGreaterThanOrEqual(yard.minX);
  });
});
