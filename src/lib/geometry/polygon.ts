import polygonClipping, { type MultiPolygon, type Polygon as PCPolygon, type Pair } from 'polygon-clipping';
import type { Pt } from '../model/types';

/** Numerical tolerance for areas (m²) and lengths (m). */
export const EPS = 1e-9;

export function signedArea(pts: Pt[]): number {
  let s = 0;
  for (let i = 0, n = pts.length; i < n; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    s += a.x * b.y - b.x * a.y;
  }
  return s / 2;
}

/** Shoelace area of a simple polygon (m²). */
export function polygonArea(pts: Pt[]): number {
  if (pts.length < 3) return 0;
  return Math.abs(signedArea(pts));
}

export function perimeter(pts: Pt[]): number {
  let s = 0;
  for (let i = 0; i < pts.length; i++) s += dist(pts[i], pts[(i + 1) % pts.length]);
  return s;
}

export function dist(a: Pt, b: Pt): number {
  return Math.hypot(b.x - a.x, b.y - a.y);
}

export function centroid(pts: Pt[]): Pt {
  const a = signedArea(pts);
  if (Math.abs(a) < EPS) {
    const n = pts.length || 1;
    return { x: pts.reduce((s, p) => s + p.x, 0) / n, y: pts.reduce((s, p) => s + p.y, 0) / n };
  }
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[(i + 1) % pts.length];
    const f = p.x * q.y - q.x * p.y;
    cx += (p.x + q.x) * f;
    cy += (p.y + q.y) * f;
  }
  return { x: cx / (6 * a), y: cy / (6 * a) };
}

export function bounds(pts: Pt[]) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const p of pts) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  return { minX, minY, maxX, maxY, width: maxX - minX, height: maxY - minY };
}

export function boundsOverlap(a: ReturnType<typeof bounds>, b: ReturnType<typeof bounds>, pad = 0) {
  return a.minX < b.maxX + pad && b.minX < a.maxX + pad && a.minY < b.maxY + pad && b.minY < a.maxY + pad;
}

/** Rectangle polygon centred on (cx, cy), `length` along local X, rotated clockwise (plan view, Y down) by `rotationDeg`. */
export function rectPolygon(cx: number, cy: number, length: number, width: number, rotationDeg = 0): Pt[] {
  const r = (rotationDeg * Math.PI) / 180;
  const c = Math.cos(r);
  const s = Math.sin(r);
  const hl = length / 2;
  const hw = width / 2;
  const local: Pt[] = [
    { x: -hl, y: -hw },
    { x: hl, y: -hw },
    { x: hl, y: hw },
    { x: -hl, y: hw },
  ];
  return local.map((p) => ({ x: cx + p.x * c - p.y * s, y: cy + p.x * s + p.y * c }));
}

/** Axis-aligned rectangle from a corner. */
export function rectFromCorner(x: number, y: number, w: number, h: number): Pt[] {
  return [
    { x, y },
    { x: x + w, y },
    { x: x + w, y: y + h },
    { x, y: y + h },
  ];
}

/** If the polygon is an axis-aligned or rotated rectangle, return its side lengths; otherwise null. */
export function rectangleSides(pts: Pt[]): { length: number; width: number } | null {
  if (pts.length !== 4) return null;
  const d = [0, 1, 2, 3].map((i) => dist(pts[i], pts[(i + 1) % 4]));
  const dot = (i: number) => {
    const a = pts[i], b = pts[(i + 1) % 4], c = pts[(i + 2) % 4];
    return (b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y);
  };
  const tol = 1e-6 * Math.max(1, d[0] * d[1]);
  if ([0, 1, 2, 3].every((i) => Math.abs(dot(i)) < tol)) return { length: d[0], width: d[1] };
  return null;
}

export function pointInPolygon(p: Pt, pts: Pt[]): boolean {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const a = pts[i], b = pts[j];
    if (a.y > p.y !== b.y > p.y && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

function segmentsCross(p1: Pt, p2: Pt, p3: Pt, p4: Pt): boolean {
  const d = (a: Pt, b: Pt, c: Pt) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const d1 = d(p3, p4, p1), d2 = d(p3, p4, p2), d3 = d(p1, p2, p3), d4 = d(p1, p2, p4);
  return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS));
}

/** True when two non-adjacent edges properly cross — such a polygon has no well-defined area. */
export function isSelfIntersecting(pts: Pt[]): boolean {
  const n = pts.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      if (Math.abs(i - j) <= 1 || (i === 0 && j === n - 1)) continue;
      if (segmentsCross(pts[i], pts[(i + 1) % n], pts[j], pts[(j + 1) % n])) return true;
    }
  }
  return false;
}

// ---- Boolean operations (exact up to floating point, independent of rendering) ----

export type Geom = MultiPolygon;

export function toGeom(pts: Pt[]): Geom {
  if (pts.length < 3 || polygonArea(pts) < EPS) return [];
  const ring: Pair[] = pts.map((p) => [p.x, p.y]);
  ring.push([pts[0].x, pts[0].y]);
  return [[ring]];
}

function ringArea(ring: Pair[]): number {
  let s = 0;
  for (let i = 0; i < ring.length - 1; i++) s += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
  return Math.abs(s / 2);
}

export function geomArea(g: Geom): number {
  let a = 0;
  for (const poly of g as PCPolygon[]) {
    if (!poly.length) continue;
    a += ringArea(poly[0]);
    for (let h = 1; h < poly.length; h++) a -= ringArea(poly[h]);
  }
  return a;
}

export function union(geoms: Geom[]): Geom {
  const g = geoms.filter((x) => x.length);
  if (!g.length) return [];
  if (g.length === 1) return g[0];
  return polygonClipping.union(g[0], ...g.slice(1));
}

export function intersect(a: Geom, b: Geom): Geom {
  if (!a.length || !b.length) return [];
  return polygonClipping.intersection(a, b);
}

export function difference(a: Geom, ...b: Geom[]): Geom {
  const sub = b.filter((x) => x.length);
  if (!a.length) return [];
  if (!sub.length) return a;
  return polygonClipping.difference(a, ...sub);
}

export function intersectionArea(a: Pt[], b: Pt[]): number {
  return geomArea(intersect(toGeom(a), toGeom(b)));
}

/** Round to a sensible display precision without hiding small non-zero values. */
export function round(v: number, dp = 2): number {
  const f = 10 ** dp;
  return Math.round(v * f) / f;
}
