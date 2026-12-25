import type { Item, Pt } from './types';
import { bounds } from '../geometry/polygon';

/**
 * Where the illustrative vehicles in the 3D view may drive. A truck leaves its dock straight along its own
 * axis until it meets a placed road, then follows the roads (through corners and junctions) to the nearest
 * dead end, which is where it leaves and later comes back. With no road in reach it stays on the paved
 * yard. Nothing here is a swept-path or traffic analysis.
 */

/** Width of the paved yard drawn around the building in the 3D view. */
export const yardMargin = (span: number) => Math.min(36, Math.max(14, span * 0.3));

export function yardRect(outline: Pt[]) {
  const b = bounds(outline);
  const m = yardMargin(Math.max(b.width, b.height, 10));
  return { minX: b.minX - m, maxX: b.maxX + m, minY: b.minY - m, maxY: b.maxY + m };
}

/** Road pieces vehicles drive along (corners only connect them). */
export const DRIVABLE = new Set(['road', 'road-junction', 'zebra-crossing']);

export interface Seg {
  id: string;
  c: Pt;
  u: Pt;
  hl: number;
  hw: number;
}

export function roadSegments(items: Item[]): Seg[] {
  return items
    .filter((i) => DRIVABLE.has(i.type) && i.length > 0.5)
    .map((i) => {
      const r = (i.rotation * Math.PI) / 180;
      return { id: i.id, c: { x: i.x, y: i.y }, u: { x: Math.cos(r), y: Math.sin(r) }, hl: i.length / 2, hw: i.width / 2 };
    });
}

const at = (s: Seg, t: number): Pt => ({ x: s.c.x + s.u.x * t, y: s.c.y + s.u.y * t });
const along = (s: Seg, p: Pt) => (p.x - s.c.x) * s.u.x + (p.y - s.c.y) * s.u.y;
const across = (s: Seg, p: Pt) => -(p.x - s.c.x) * s.u.y + (p.y - s.c.y) * s.u.x;
const len = (pts: Pt[]) => pts.reduce((a, p, i) => (i ? a + Math.hypot(p.x - pts[i - 1].x, p.y - pts[i - 1].y) : 0), 0);

/** Parameter on `s` where its centreline crosses `o`'s centreline, or undefined when they run parallel. */
function cross(s: Seg, o: Seg): number | undefined {
  const den = s.u.x * o.u.y - s.u.y * o.u.x;
  if (Math.abs(den) < 1e-6) return undefined;
  const dx = o.c.x - s.c.x, dy = o.c.y - s.c.y;
  return (dx * o.u.y - dy * o.u.x) / den;
}

/**
 * Shortest drive along the network from point `t0` on `seg`, to a dead end. Returns the polyline of
 * centreline points (starting at the entry point).
 */
function toDeadEnd(segs: Seg[], seg: Seg, t0: number): Pt[] {
  let best: Pt[] | undefined;
  const walk = (s: Seg, t: number, dir: 1 | -1, path: Pt[], seen: Set<string>) => {
    if (seen.size > 14) return;
    const endT = dir * s.hl;
    const end = at(s, endT);
    // Connections reached before or at this end of the segment.
    const links: { t: number; o: Seg; ot: number; dirs: (1 | -1)[] }[] = [];
    for (const o of segs) {
      if (seen.has(o.id)) continue;
      const tol = s.hw + o.hw + 1.5;
      const ct = cross(s, o);
      if (ct === undefined) {
        // Collinear continuation: the other piece starts near this end and carries on beyond it.
        if (Math.abs(across(s, o.c)) > 0.6) continue;
        const ends = [along(s, at(o, -o.hl)), along(s, at(o, o.hl))].map((v) => dir * v);
        if (Math.min(...ends) <= dir * endT + tol && Math.max(...ends) > dir * endT + 1) {
          const same = (o.u.x * s.u.x + o.u.y * s.u.y > 0 ? 1 : -1) * dir;
          links.push({ t: endT, o, ot: Math.max(-o.hl, Math.min(o.hl, along(o, end))), dirs: [same as 1 | -1] });
        }
        continue;
      }
      const ot = along(o, at(s, ct));
      if (Math.abs(ot) > o.hl + tol) continue;
      // Branches only where this piece ends (a T or a corner), ahead of the vehicle.
      if (Math.abs(ct - endT) > tol || dir * (ct - t) <= 0) continue;
      links.push({ t: ct, o, ot, dirs: [1, -1] });
    }
    const here = [...path, end];
    if (!links.length) {
      if (!best || len(here) < len(best)) best = here;
      return;
    }
    for (const l of links) {
      const x = at(s, l.t);
      const next = new Set(seen).add(l.o.id);
      for (const d of l.dirs) {
        // Skip a stub shorter than the road is wide (the far side of a corner).
        if (d * l.ot >= l.o.hl - Math.max(1, l.o.hw)) continue;
        walk(l.o, l.ot, d, [...path, x], next);
      }
    }
  };
  for (const d of [1, -1] as const) walk(seg, t0, d, [at(seg, t0)], new Set([seg.id]));
  return best ?? [at(seg, t0)];
}

export interface VehicleRoute {
  /** Dock position, then the point where the vehicle meets a road, then along the roads to the exit. */
  path: Pt[];
  /** Length of the first leg (dock to road). */
  connector: number;
  onRoads: boolean;
}

/** Route for a placed vehicle: its forward axis is the item's +length direction. */
export function vehicleRoute(item: Item, segs: Seg[], yard: { minX: number; maxX: number; minY: number; maxY: number }): VehicleRoute {
  const r = (item.rotation * Math.PI) / 180;
  const f = { x: Math.cos(r), y: Math.sin(r) };
  const P = { x: item.x, y: item.y };
  let hit: { s: Seg; t: number; dist: number } | undefined;
  for (const s of segs) {
    const a = along(s, P), c = across(s, P);
    if (Math.abs(a) <= s.hl + 0.5 && Math.abs(c) <= s.hw + 0.5) {
      hit = { s, t: Math.max(-s.hl, Math.min(s.hl, a)), dist: 0 };
      break;
    }
    // Where the forward ray meets this road's centreline.
    const den = f.x * s.u.y - f.y * s.u.x;
    if (Math.abs(den) < 1e-6) continue;
    const dx = s.c.x - P.x, dy = s.c.y - P.y;
    const d = (dx * s.u.y - dy * s.u.x) / den;
    if (d < 0 || d > 60) continue;
    const q = { x: P.x + f.x * d, y: P.y + f.y * d };
    const t = along(s, q);
    if (Math.abs(t) > s.hl + 0.5) continue;
    if (!hit || d < hit.dist) hit = { s, t: Math.max(-s.hl, Math.min(s.hl, t)), dist: d };
  }
  if (hit) {
    const road = toDeadEnd(segs, hit.s, hit.t);
    const path = hit.dist > 0.05 ? [P, ...road] : [P, ...road.slice(1)];
    return { path, connector: hit.dist, onRoads: true };
  }
  // No road ahead: drive out along the axis but stop inside the paved yard.
  let reach = 45;
  for (const [lim, v, p] of [[yard.maxX, f.x, P.x], [yard.minX, f.x, P.x], [yard.maxY, f.y, P.y], [yard.minY, f.y, P.y]] as const) {
    if (Math.abs(v) < 1e-6) continue;
    const d = (lim - p) / v;
    if (d > 0) reach = Math.min(reach, d - item.length / 2 - 1);
  }
  reach = Math.max(0, reach);
  return { path: [P, { x: P.x + f.x * reach, y: P.y + f.y * reach }], connector: reach, onRoads: false };
}

/** Point and direction of travel at distance `d` along a polyline. */
export function pointAlong(path: Pt[], d: number): { p: Pt; dir: Pt } {
  let rest = Math.max(0, d);
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (L < 1e-9) continue;
    const dir = { x: (b.x - a.x) / L, y: (b.y - a.y) / L };
    if (rest <= L || i === path.length - 1) {
      const k = Math.min(rest, L);
      return { p: { x: a.x + dir.x * k, y: a.y + dir.y * k }, dir };
    }
    rest -= L;
  }
  const last = path[path.length - 1];
  return { p: last, dir: { x: 1, y: 0 } };
}

export const pathLength = len;

const ease = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));

/**
 * Pose of the vehicle `time` seconds into its cycle: arrive along the roads, reverse onto the dock,
 * wait, pull out and drive away. Heading is the direction the cab faces (radians, plan coordinates).
 */
export function vehiclePose(route: VehicleRoute, time: number): { p: Pt; heading: number; visible: boolean } {
  const total = pathLength(route.path);
  const Lc = route.connector, Lr = total - Lc;
  const vRoad = 7, vBack = 2.2, vOut = 3.5;
  // A vehicle parked on the road itself still takes a moment to swing round.
  const T = { in: Lr / vRoad, back: Math.max(Lc / vBack, 2.5), hold: 10, out: Lc / vOut, away: Lr / vRoad, gap: 5 };
  const cycle = T.in + T.back + T.hold + T.out + T.away + T.gap;
  let t = ((time % cycle) + cycle) % cycle;
  const look = (d: number, sign: 1 | -1) => {
    // Average the direction a little either side so corners turn smoothly.
    const a = pointAlong(route.path, d - 2), b = pointAlong(route.path, d + 2);
    const dx = b.p.x - a.p.x, dy = b.p.y - a.p.y;
    const h = Math.hypot(dx, dy) > 1e-6 ? Math.atan2(dy, dx) : Math.atan2(b.dir.y, b.dir.x);
    return sign > 0 ? h : h + Math.PI;
  };
  const dockHeading = Math.atan2(pointAlong(route.path, 0).dir.y, pointAlong(route.path, 0).dir.x);
  if (t < T.in) {
    // Arriving: drive forward from the exit back towards the dock road.
    const d = total - Lr * ease(t / T.in);
    return { p: pointAlong(route.path, d).p, heading: Lr > 0 ? look(Math.max(d, Lc + 2), -1) : dockHeading, visible: t > 0.2 };
  }
  t -= T.in;
  if (t < T.back) {
    // Reversing onto the dock: the cab swings round to face out along the dock axis.
    const k = ease(t / T.back);
    const d = Lc * (1 - k);
    const from = Lr > 0 ? look(Lc + 2, -1) : dockHeading;
    return { p: pointAlong(route.path, d).p, heading: lerpAngle(from, dockHeading, ease(Math.min(1, t / 2.5))), visible: true };
  }
  t -= T.back;
  if (t < T.hold) return { p: route.path[0], heading: dockHeading, visible: true };
  t -= T.hold;
  if (t < T.out) {
    const d = Lc * ease(t / T.out);
    return { p: pointAlong(route.path, d).p, heading: dockHeading, visible: true };
  }
  t -= T.out;
  if (t < T.away) {
    const d = Lc + Lr * ease(t / T.away);
    return { p: pointAlong(route.path, d).p, heading: look(d, 1), visible: t < T.away - 0.2 };
  }
  return { p: route.path[route.path.length - 1], heading: 0, visible: false };
}

function lerpAngle(a: number, b: number, k: number) {
  let d = b - a;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return a + d * k;
}
