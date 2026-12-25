import type { EntityRef, Item, Project, Pt, Wall, Zone } from './types';
import { bounds, rectPolygon } from '../geometry/polygon';
import { uid } from './factory';

/**
 * Something the user saved to their own library: one object, or an assembly of objects, walls and zones.
 * Positions are stored relative to the asset's centre, so it can be placed anywhere in any layout.
 */
export interface LibraryAsset {
  id: string;
  name: string;
  savedAt: string;
  items: Omit<Item, 'id' | 'groupId' | 'locked'>[];
  walls: Omit<Wall, 'id' | 'locked'>[];
  zones: Omit<Zone, 'id' | 'locked'>[];
  /** Overall size of the asset (m), for the library card. */
  size: { length: number; width: number };
}

/** Library keys: a catalogue type (`cat:pallet-rack`) or a saved asset (`asset:<id>`). */
export type LibraryKey = `cat:${string}` | `asset:${string}`;

/** Snapshot the selected items, walls and zones as a reusable asset. Returns undefined if nothing can be saved. */
export function makeAsset(p: Project, refs: EntityRef[], name: string): LibraryAsset | undefined {
  const ids = new Set(refs.map((r) => r.id));
  const items = p.items.filter((i) => ids.has(i.id));
  const walls = p.walls.filter((w) => ids.has(w.id));
  const zones = p.zones.filter((z) => ids.has(z.id));
  if (!items.length && !walls.length && !zones.length) return undefined;
  const pts: Pt[] = [
    ...items.flatMap((i) => rectPolygon(i.x, i.y, i.length, i.width, i.rotation)),
    ...walls.flatMap((w) => [w.a, w.b]),
    ...zones.flatMap((z) => z.polygon),
  ];
  const b = bounds(pts);
  const c = { x: (b.minX + b.maxX) / 2, y: (b.minY + b.maxY) / 2 };
  const rel = (q: Pt) => ({ x: round(q.x - c.x), y: round(q.y - c.y) });
  return {
    id: uid('asset'),
    name: name.trim() || (items.length === 1 && !walls.length && !zones.length ? items[0].name : 'Assembly'),
    savedAt: new Date().toISOString(),
    items: items.map(({ id: _i, groupId: _g, locked: _l, gateZoneId: _z, ...rest }) => ({ ...structuredClone(rest), ...rel(rest) })),
    walls: walls.map(({ id: _i, locked: _l, ...rest }) => ({ ...structuredClone(rest), a: rel(rest.a), b: rel(rest.b) })),
    zones: zones.map(({ id: _i, locked: _l, ...rest }) => ({ ...structuredClone(rest), polygon: rest.polygon.map(rel) })),
    size: { length: round(b.width), width: round(b.height) },
  };
}

/**
 * Add an asset to a project centred on `at`. Everything gets fresh ids; an assembly's objects share one
 * new group so they move together (Ungroup keeps the objects). Returns refs to what was added.
 */
export function placeAsset(p: Project, a: LibraryAsset, at: Pt): EntityRef[] {
  const out: EntityRef[] = [];
  const gid = a.items.length > 1 ? uid('grp') : undefined;
  for (const it of a.items) {
    const n: Item = { ...structuredClone(it), id: uid('itm'), x: at.x + it.x, y: at.y + it.y, locked: false, groupId: gid };
    p.items.push(n);
    out.push({ kind: 'item', id: n.id });
  }
  for (const w of a.walls) {
    const n: Wall = { ...structuredClone(w), id: uid('wall'), a: { x: at.x + w.a.x, y: at.y + w.a.y }, b: { x: at.x + w.b.x, y: at.y + w.b.y }, locked: false };
    p.walls.push(n);
    out.push({ kind: 'wall', id: n.id });
  }
  for (const z of a.zones) {
    const n: Zone = { ...structuredClone(z), id: uid('zn'), polygon: z.polygon.map((q) => ({ x: at.x + q.x, y: at.y + q.y })), locked: false };
    p.zones.push(n);
    out.push({ kind: 'zone', id: n.id });
  }
  return out;
}

/** What an asset contains, in words, for its library card. */
export function describeAsset(a: LibraryAsset): string {
  const n = a.items.length + a.walls.length + a.zones.length;
  if (n === 1 && a.items.length === 1) return `${fmt1(a.items[0].length)} × ${fmt1(a.items[0].width)} m`;
  return `${n} parts, ${fmt1(a.size.length)} × ${fmt1(a.size.width)} m`;
}

const round = (v: number) => Math.round(v * 1000) / 1000;
const fmt1 = (v: number) => (Math.round(v * 10) / 10).toString();
