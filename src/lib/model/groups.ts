import type { BulkLayout, Item, ItemGroup, Project, Pt } from './types';
import { arrange, rotateAnchor, type BulkResult } from '../calc/bulk';
import { uid } from './factory';

/** Fields every unit of a bulk arrangement shares with its template. */
const SHARED: (keyof Item)[] = ['type', 'name', 'category', 'length', 'width', 'height', 'elevation', 'color', 'dimSource', 'clearance', 'clearanceMode', 'storagePositions', 'unitCost', 'costSource', 'notes'];

export function groupMembers(p: Project, groupId: string): Item[] {
  return p.items.filter((i) => i.groupId === groupId);
}

export function bulkGroupOf(p: Project, itemId: string): ItemGroup | undefined {
  const it = p.items.find((i) => i.id === itemId);
  return it?.groupId ? p.groups.find((g) => g.id === it.groupId) : undefined;
}

export function zonePolygon(p: Project, zoneId?: string): Pt[] | undefined {
  return zoneId ? p.zones.find((z) => z.id === zoneId)?.polygon : undefined;
}

/** Evaluate an arrangement against the current project without changing it (used for the live preview). */
export function evaluateGroup(p: Project, g: Pick<ItemGroup, 'x' | 'y' | 'rotation' | 'layout'>, unit: Pick<Item, 'length' | 'width' | 'clearance' | 'clearanceMode'>): BulkResult {
  return arrange(unit, g.layout, { x: g.x, y: g.y }, g.rotation, { zone: zonePolygon(p, g.layout.zoneId), building: p.building.outline });
}

/**
 * Rewrite the member items of a bulk group from its layout. Existing members keep their ids (in row
 * order) so selections, notes and undo stay predictable; extra members are created, surplus removed.
 * Every member is a real item with quantity 1.
 */
export function applyGroup(p: Project, groupId: string, template?: Item): BulkResult | undefined {
  const g = p.groups.find((x) => x.id === groupId);
  if (!g) return undefined;
  const members = groupMembers(p, groupId);
  const t = template ?? members[0];
  if (!t) return undefined;
  const r = evaluateGroup(p, g, t);
  const slots = r.slots.filter((s) => s.placed);
  const next: Item[] = slots.map((s, k) => {
    const base: Item = members[k] ? { ...members[k] } : { ...structuredClone(t), id: uid('itm'), locked: false };
    for (const f of SHARED) (base as unknown as Record<string, unknown>)[f] = structuredClone(t[f]);
    base.x = s.x;
    base.y = s.y;
    base.rotation = s.rotation;
    base.quantity = 1;
    base.groupId = g.id;
    base.locked = g.locked;
    return base;
  });
  const firstIdx = p.items.findIndex((i) => i.groupId === groupId);
  const rest = p.items.filter((i) => i.groupId !== groupId);
  const at = firstIdx < 0 ? rest.length : Math.min(firstIdx, rest.length);
  p.items = [...rest.slice(0, at), ...next, ...rest.slice(at)];
  return r;
}

/** Turn one placed item into a bulk group anchored where the item is (or at the zone's corner). */
export function makeGroupFromItem(p: Project, itemId: string, layout: BulkLayout): string | undefined {
  const it = p.items.find((i) => i.id === itemId);
  if (!it) return undefined;
  const cw = layout.orientation === 90 ? it.width : it.length;
  const cd = layout.orientation === 90 ? it.length : it.width;
  const zone = zonePolygon(p, layout.zoneId);
  let anchor: Pt = { x: it.x - cw / 2, y: it.y - cd / 2 };
  let rotation = 0;
  if (zone) {
    // Start at the zone's top-left corner, along its first edge.
    const top = zone.reduce((a, q) => (q.y + q.x < a.y + a.x ? q : a), zone[0]);
    const i = zone.indexOf(top), nx = zone[(i + 1) % zone.length], pv = zone[(i - 1 + zone.length) % zone.length];
    const e1 = Math.atan2(nx.y - top.y, nx.x - top.x), e2 = Math.atan2(pv.y - top.y, pv.x - top.x);
    // Use whichever edge from that corner runs closest to +X.
    const ang = Math.abs(Math.cos(e1)) >= Math.abs(Math.cos(e2)) ? e1 : e2;
    anchor = { ...top };
    rotation = Math.round(((ang * 180) / Math.PI) * 100) / 100;
    if (Math.abs(rotation) < 1e-6) rotation = 0;
  }
  const g: ItemGroup = {
    id: uid('grp'),
    name: `${layout.quantity} × ${it.name}`,
    type: it.type,
    x: anchor.x,
    y: anchor.y,
    rotation,
    layout: { ...layout },
    locked: false,
  };
  p.groups.push(g);
  it.groupId = g.id;
  it.quantity = 1;
  applyGroup(p, g.id, it);
  return g.id;
}

/** Rotate a bulk group around its centre and rebuild its members. */
export function rotateGroup(p: Project, groupId: string, deg: number) {
  const g = p.groups.find((x) => x.id === groupId);
  const t = g && groupMembers(p, groupId)[0];
  if (!g || !t || g.locked) return;
  const r = evaluateGroup(p, g, t);
  Object.assign(g, rotateAnchor(g, r, deg));
  applyGroup(p, groupId, t);
}

/** Drop group records whose members are all gone. */
export function pruneGroups(p: Project) {
  const used = new Set(p.items.map((i) => i.groupId).filter(Boolean));
  p.groups = p.groups.filter((g) => used.has(g.id));
}

/**
 * Repair arrangements whose anchor drifted away from their units (older builds added the drag offset to
 * the anchor on every pointer move in 3D). The units are the truth: the anchor is shifted so the layout
 * reproduces them. Arrangements whose units no longer match their layout's shape are left alone.
 */
export function reanchorGroups(p: Project): number {
  let fixed = 0;
  for (const g of p.groups) {
    const members = groupMembers(p, g.id);
    if (!members.length) continue;
    // Compare shapes only: a drifted anchor puts every slot outside the building, so ignore `placed`.
    const slots = evaluateGroup(p, { ...g, layout: { ...g.layout, zoneId: undefined, fitWithinZone: false } }, members[0]).slots;
    if (slots.length < members.length) continue;
    const dx = members[0].x - slots[0].x, dy = members[0].y - slots[0].y;
    if (Math.hypot(dx, dy) < 0.01) continue;
    const fits = members.every((m, k) => Math.hypot(m.x - (slots[k].x + dx), m.y - (slots[k].y + dy)) < 0.05 && Math.abs(m.rotation - slots[k].rotation) < 0.5);
    if (!fits) continue;
    g.x += dx;
    g.y += dy;
    fixed++;
  }
  return fixed;
}
