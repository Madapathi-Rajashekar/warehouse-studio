import type { Item, Pt } from '../model/types';
import { catalogEntry } from '../model/catalog';

export interface EdgeHit { edgeIndex: number; t: number; dist: number; point: Pt; angleDeg: number; length: number }

/** Nearest point on any outline edge. */
export function nearestEdge(outline: Pt[], p: Pt): EdgeHit | null {
  let best: EdgeHit | null = null;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const L2 = dx * dx + dy * dy;
    if (L2 === 0) continue;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
    const q = { x: a.x + t * dx, y: a.y + t * dy };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    if (!best || d < best.dist) best = { edgeIndex: i, t: t * Math.sqrt(L2), dist: d, point: q, angleDeg: (Math.atan2(dy, dx) * 180) / Math.PI, length: Math.sqrt(L2) };
  }
  return best;
}

/** Snap a door/window/gate onto the nearest exterior wall (position + orientation). */
export function snapToWall(item: Item, outline: Pt[], maxDist = 3): Partial<Item> | null {
  if (!catalogEntry(item.type)?.onWall) return null;
  const h = nearestEdge(outline, item);
  if (!h || h.dist > maxDist) return null;
  return { x: h.point.x, y: h.point.y, rotation: ((h.angleDeg % 360) + 360) % 360 };
}

export interface Opening { from: number; to: number; bottom: number; top: number; item: Item }

/** Openings along each outline edge, used to cut exterior walls in 3D. */
export function edgeOpenings(outline: Pt[], items: Item[], tolerance = 0.6): Opening[][] {
  const out: Opening[][] = outline.map(() => []);
  for (const it of items) {
    if (!catalogEntry(it.type)?.onWall) continue;
    const h = nearestEdge(outline, it);
    if (!h || h.dist > tolerance) continue;
    const from = Math.max(0, h.t - it.length / 2);
    const to = Math.min(h.length, h.t + it.length / 2);
    out[h.edgeIndex].push({ from, to, bottom: it.elevation, top: it.elevation + it.height, item: it });
  }
  for (const list of out) list.sort((a, b) => a.from - b.from);
  return out;
}
