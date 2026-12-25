import { describe, expect, it } from 'vitest';
import { block24, block34 } from './helpers';
import { newItem, newProject, newZone } from '@/lib/model/factory';
import { makeClip, pasteClip } from '@/lib/model/clipboard';
import { makeGroupFromItem } from '@/lib/model/groups';
import { DEFAULT_LAYOUT } from '@/lib/calc/bulk';
import { rectFromCorner } from '@/lib/geometry/polygon';
import { expandGroups, useStore } from '@/store/project';
import type { Annotation, EntityRef } from '@/lib/model/types';

function layout() {
  const p = newProject({ length: 60, width: 40 });
  const bench = block24({ x: 10, y: 10 });
  Object.assign(bench, { rotation: 90, color: '#123456', notes: 'Bench A', clearance: 0.6, locked: true });
  const a = block24({ x: 20, y: 10 }), b = block24({ x: 23, y: 10 });
  a.groupId = b.groupId = 'grp_manual';
  p.items.push(bench, a, b);
  p.zones.push(newZone('packing', rectFromCorner(5, 5, 10, 8), 'Packing'));
  p.walls.push({ id: 'wall_1', a: { x: 5, y: 15 }, b: { x: 15, y: 15 }, thickness: 0.15, height: 3, color: '#ccc', locked: false });
  p.assets = [{ id: 'img_logo', name: 'logo.png', dataUrl: 'data:image/png;base64,AA==', width: 10, height: 10 }];
  const logo = { id: 'ann_1', kind: 'logo', x: 30, y: 30, width: 6, height: 6, rotation: 0, z: 0, locked: false, assetId: 'img_logo' } as unknown as Annotation;
  p.annotations.push(logo);
  return { p, bench, a, b };
}

describe('object clipboard', () => {
  it('copies and pastes everything with fresh ids, unlocked, offset, keeping sizes, rotation, colours and notes', () => {
    const { p, bench } = layout();
    const refs: EntityRef[] = [{ kind: 'item', id: bench.id }, { kind: 'zone', id: p.zones[0].id }, { kind: 'wall', id: 'wall_1' }, { kind: 'annotation', id: 'ann_1' }];
    const clip = makeClip(p, refs)!;
    const out = pasteClip(p, clip, 1);
    expect(out).toHaveLength(4);
    const copy = p.items[p.items.length - 1];
    expect(copy.id).not.toBe(bench.id);
    expect(copy).toMatchObject({ x: 11, y: 11, rotation: 90, color: '#123456', notes: 'Bench A', clearance: 0.6, locked: false });
    expect(bench.locked).toBe(true); // the source is untouched
    expect(p.zones[1].name).toBe('Packing (copy)');
    expect(p.zones[1].polygon[0]).toEqual({ x: 6, y: 6 });
    expect(p.walls[1].a).toEqual({ x: 6, y: 16 });
    expect(p.annotations[1].z).toBeGreaterThan(p.annotations[0].z);
  });

  it('keeps a group together under a new group id, and repeated pastes stay independent', () => {
    const { p, a } = layout();
    const clip = makeClip(p, expandGroups(p, [{ kind: 'item', id: a.id }]))!;
    expect(clip.items).toHaveLength(2);
    pasteClip(p, clip, 1);
    pasteClip(p, clip, 2);
    const groups = new Set(p.items.map((i) => i.groupId).filter(Boolean));
    expect(groups.size).toBe(3);
    expect(p.items.filter((i) => i.groupId && i.groupId !== 'grp_manual').length).toBe(4);
  });

  it('copies a bulk arrangement with its layout record', () => {
    const p = newProject({ length: 60, width: 40 });
    const t = block24({ x: 10, y: 10 });
    p.items.push(t);
    const gid = makeGroupFromItem(p, t.id, { ...DEFAULT_LAYOUT, quantity: 4 })!;
    const clip = makeClip(p, expandGroups(p, [{ kind: 'item', id: t.id }]))!;
    expect(clip.groups).toHaveLength(1);
    pasteClip(p, clip, 5);
    expect(p.groups).toHaveLength(2);
    const ng = p.groups[1];
    expect(ng.id).not.toBe(gid);
    expect(ng.x).toBeCloseTo(p.groups[0].x + 5);
    expect(p.items.filter((i) => i.groupId === ng.id)).toHaveLength(4);
  });

  it('pastes into another layout with the logo image it needs', () => {
    const { p } = layout();
    const clip = makeClip(p, [{ kind: 'annotation', id: 'ann_1' }])!;
    const q = newProject();
    pasteClip(q, clip, 0);
    expect(q.annotations[0]).toMatchObject({ x: 30, y: 30, assetId: 'img_logo' });
    expect(q.assets.map((x) => x.id)).toContain('img_logo');
  });

  it('store: copy, paste steps away, paste in place keeps position, all undoable', () => {
    const { p, bench } = layout();
    bench.locked = false;
    useStore.setState({ project: p, selection: [{ kind: 'item', id: bench.id }], past: [], future: [] });
    expect(useStore.getState().copySelection()).toBe(1);
    useStore.getState().pasteClipboard();
    useStore.getState().pasteClipboard();
    useStore.getState().pasteClipboard(true);
    const xs = useStore.getState().project.items.filter((i) => i.notes === 'Bench A').map((i) => i.x).sort((m, n) => m - n);
    const step = Math.max(1, p.settings.gridSize * 2);
    expect(xs).toEqual([10, 10, 10 + step, 10 + 2 * step]);
    useStore.getState().undo();
    useStore.getState().undo();
    useStore.getState().undo();
    expect(useStore.getState().project.items.filter((i) => i.notes === 'Bench A')).toHaveLength(1);
  });
});
