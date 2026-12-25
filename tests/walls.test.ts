import { describe, expect, it } from 'vitest';
import { block24, block34 } from './helpers';
import { newItem, newProject } from '@/lib/model/factory';
import { computeSpace } from '@/lib/calc/space';
import { useStore } from '@/store/project';
import type { Wall } from '@/lib/model/types';

const wall = (ax: number, ay: number, bx: number, by: number, locked = false): Wall =>
  ({ id: `wall_${ax}_${ay}_${bx}_${by}`, a: { x: ax, y: ay }, b: { x: bx, y: by }, thickness: 0.15, height: 3, color: '#ccc', locked });

describe('drawn walls', () => {
  it('a wall through equipment is flagged, and moving it clear removes the warning', () => {
    const p = newProject({ length: 40, width: 25 });
    const t = block24({ x: 20, y: 12.5 });
    t.length = 3; t.width = 4; t.clearance = 0;
    p.items.push(t);
    p.walls.push(wall(16, 12.5, 24, 12.5));
    const hit = computeSpace(p).warnings.filter((w) => w.ids.includes(p.walls[0].id));
    expect(hit.some((w) => w.level === 'error' && w.ids.includes(t.id))).toBe(true);

    p.walls[0] = wall(16, 20, 24, 20);
    expect(computeSpace(p).warnings.some((w) => w.ids.includes(p.walls[0].id))).toBe(false);
  });

  it('a wall outside the building is flagged', () => {
    const p = newProject({ length: 10, width: 10 });
    p.walls.push(wall(8, 5, 14, 5));
    expect(computeSpace(p).warnings.some((w) => w.ids.includes(p.walls[0].id) && w.message.includes('outside the building'))).toBe(true);
  });

  it('Rotate 90° turns a wall about its midpoint and leaves locked walls alone', () => {
    const p = newProject({ length: 40, width: 25 });
    p.walls.push(wall(4, 21, 13.5, 21), wall(4, 5, 10, 5, true));
    useStore.setState({ project: p, selection: p.walls.map((w) => ({ kind: 'wall' as const, id: w.id })) });
    useStore.getState().rotateSelection(90);
    const [a, b] = useStore.getState().project.walls;
    expect(a.a.x).toBeCloseTo(8.75); expect(a.b.x).toBeCloseTo(8.75);
    expect(Math.abs(a.b.y - a.a.y)).toBeCloseTo(9.5);
    expect((a.a.y + a.b.y) / 2).toBeCloseTo(21);
    expect(b.a).toEqual({ x: 4, y: 5 }); expect(b.b).toEqual({ x: 10, y: 5 });
  });
});
