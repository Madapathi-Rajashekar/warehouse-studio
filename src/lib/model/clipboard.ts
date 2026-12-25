import type { Annotation, Asset, EntityRef, Item, ItemGroup, Project, Wall, Zone } from './types';
import { uid } from './factory';

/**
 * Object clipboard. A copy keeps the selected items (with their whole arrangement or group), zones, walls and
 * decorations exactly as drawn, so a paste reproduces sizes, rotations, colours, notes and relative positions.
 * Ids are replaced on every paste, so the same clip can be pasted again, or into another layout.
 */
export interface Clip {
  version: 1;
  sourceProjectId: string;
  copiedAt: string;
  items: Item[];
  zones: Zone[];
  walls: Wall[];
  annotations: Annotation[];
  /** Bulk arrangements whose units are all in the clip. */
  groups: ItemGroup[];
  /** Images used by copied logos, so they still show in another layout. */
  assets: Asset[];
}

export const clipSize = (c: Clip) => c.items.length + c.zones.length + c.walls.length + c.annotations.length;

/** Copy what `refs` points to. Pass the selection already expanded to whole groups. */
export function makeClip(p: Project, refs: EntityRef[]): Clip | undefined {
  const ids = new Set(refs.map((r) => r.id));
  const items = p.items.filter((i) => ids.has(i.id));
  const zones = p.zones.filter((z) => ids.has(z.id));
  const walls = p.walls.filter((w) => ids.has(w.id));
  const annotations = p.annotations.filter((a) => ids.has(a.id));
  if (!items.length && !zones.length && !walls.length && !annotations.length) return undefined;
  const gids = new Set(items.map((i) => i.groupId).filter(Boolean));
  const groups = p.groups.filter((g) => gids.has(g.id) && p.items.filter((i) => i.groupId === g.id).every((i) => ids.has(i.id)));
  const assetIds = new Set(annotations.map((a) => a.assetId).filter(Boolean));
  return structuredClone({
    version: 1 as const,
    sourceProjectId: p.id,
    copiedAt: new Date().toISOString(),
    items, zones, walls, annotations, groups,
    assets: (p.assets ?? []).filter((a) => assetIds.has(a.id)),
  });
}

/**
 * Add a clip to a project, shifted by `off` metres in both directions (0 = paste in place).
 * Returns refs to everything added, unlocked, for selecting.
 */
export function pasteClip(p: Project, clip: Clip, off: number): EntityRef[] {
  const out: EntityRef[] = [];
  const groupMap = new Map<string, string>();
  const zoneMap = new Map<string, string>();
  const names = new Set(p.zones.map((z) => z.name));

  for (const z of clip.zones) {
    const id = uid('zn');
    zoneMap.set(z.id, id);
    const name = names.has(z.name) ? `${z.name} (copy)` : z.name;
    p.zones.push({ ...structuredClone(z), id, name, polygon: z.polygon.map((q) => ({ x: q.x + off, y: q.y + off })), locked: false });
    out.push({ kind: 'zone', id });
  }
  for (const g of clip.groups) {
    const id = uid('grp');
    groupMap.set(g.id, id);
    p.groups.push({ ...structuredClone(g), id, x: g.x + off, y: g.y + off, locked: false });
  }
  for (const it of clip.items) {
    // Manual groups (no arrangement record) still get a fresh id, so the copy moves as its own group.
    if (it.groupId && !groupMap.has(it.groupId)) groupMap.set(it.groupId, uid('grp'));
    const c: Item = { ...structuredClone(it), id: uid('itm'), x: it.x + off, y: it.y + off, locked: false, groupId: it.groupId ? groupMap.get(it.groupId) : undefined };
    // A gate keeps its zone only if that zone came along or exists in this layout.
    if (c.gateZoneId) c.gateZoneId = zoneMap.get(c.gateZoneId) ?? (p.zones.some((z) => z.id === c.gateZoneId) ? c.gateZoneId : undefined);
    p.items.push(c);
    out.push({ kind: 'item', id: c.id });
  }
  for (const w of clip.walls) {
    const id = uid('wall');
    p.walls.push({ ...structuredClone(w), id, a: { x: w.a.x + off, y: w.a.y + off }, b: { x: w.b.x + off, y: w.b.y + off }, locked: false });
    out.push({ kind: 'wall', id });
  }
  if (clip.assets.length) {
    p.assets ??= [];
    for (const a of clip.assets) if (!p.assets.some((x) => x.id === a.id)) p.assets.push(structuredClone(a));
  }
  let z = Math.max(0, ...p.annotations.map((a) => a.z));
  for (const a of [...clip.annotations].sort((x, y) => x.z - y.z)) {
    const id = uid('ann');
    p.annotations.push({ ...structuredClone(a), id, x: a.x + off, y: a.y + off, locked: false, z: ++z });
    out.push({ kind: 'annotation', id });
  }
  return out;
}
