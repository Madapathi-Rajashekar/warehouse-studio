import type { Item, Project, Pt, RackSpec } from '../model/types';

/**
 * Selective pallet racking. All sizes in metres.
 * Bay: 2.70 m clear beam for three Euro pallets on their short side (3 × 0.80 + 4 × 0.075), 0.10 m uprights,
 * 1.10 m frame depth. See docs/CALCULATION-METHODOLOGY.md for attribution. These are planning sizes, not a rack design.
 */
export const RACK = { palletPitch: 0.875, firstGap: 0.075, upright: 0.1, depth: 1.1, flueGap: 0.2, beam: 0.12, topGap: 0.13 } as const;
export const PALLET = { length: 1.2, width: 0.8, height: 0.144 } as const;

export const beamLength = (palletsPerBay: number) => palletsPerBay * RACK.palletPitch + RACK.firstGap;
export const bayPitch = (palletsPerBay: number) => beamLength(palletsPerBay) + RACK.upright;
/** Floor-to-floor distance between levels: load, handling gap and beam. */
export const levelPitch = (loadHeight: number) => loadHeight + RACK.topGap + RACK.beam;

/** Outside size of a run; `height` is the top of the highest load. */
export function rackSize(s: RackSpec) {
  return {
    length: s.bays * bayPitch(s.palletsPerBay) + RACK.upright,
    width: s.sides === 2 ? RACK.depth * 2 + RACK.flueGap : RACK.depth,
    height: (s.levels - 1) * levelPitch(s.loadHeight) + s.loadHeight,
  };
}

export const rackPositions = (s: RackSpec) => s.bays * s.levels * s.palletsPerBay * s.sides;

/** Highest number of levels (floor level included) that keeps `sprinklerGap` free under the roof. */
export function maxLevels(clearHeight: number, loadHeight: number, sprinklerGap: number) {
  const room = clearHeight - sprinklerGap - loadHeight;
  return room < 0 ? 0 : Math.floor(room / levelPitch(loadHeight) + 1e-9) + 1;
}

/** Change a rack and keep its size and pallet positions in step. */
export function applyRack(it: Item, patch: Partial<RackSpec>) {
  if (!it.rack) return;
  it.rack = { ...it.rack, ...patch };
  Object.assign(it, rackSize(it.rack));
  it.storagePositions = rackPositions(it.rack);
}

export interface Aisle { a: string; b: string; width: number; length: number; mid: Pt; rotation: number }

/** Aisles between parallel racks: the free width between two facing runs with nothing in between. */
export function rackAisles(p: Project): Aisle[] {
  const racks = p.items.filter((i) => i.rack);
  const out: Aisle[] = [];
  for (const a of racks) {
    const r = (a.rotation * Math.PI) / 180;
    const u = { x: Math.cos(r), y: Math.sin(r) }, v = { x: -u.y, y: u.x };
    let best: Aisle | undefined;
    // Look only towards +v, so each aisle is found once per pair.
    for (const b of racks) {
      if (a === b || Math.abs((((a.rotation - b.rotation) % 180) + 180) % 180) > 0.5) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const along = dx * u.x + dy * u.y, across = dx * v.x + dy * v.y;
      const overlap = Math.min(a.length / 2, along + b.length / 2) - Math.max(-a.length / 2, along - b.length / 2);
      const gap = across - a.width / 2 - b.width / 2;
      // Under 0.6 m is a flue space between back-to-back runs, not an aisle.
      if (overlap < 0.5 || across <= 0 || gap < 0.6) continue;
      if (!best || gap < best.width) {
        const m = across - b.width / 2 - gap / 2;
        const c = (Math.max(-a.length / 2, along - b.length / 2) + Math.min(a.length / 2, along + b.length / 2)) / 2;
        best = { a: a.id, b: b.id, width: gap, length: overlap, rotation: a.rotation, mid: { x: a.x + u.x * c + v.x * m, y: a.y + u.y * c + v.y * m } };
      }
    }
    if (best) out.push(best);
  }
  // Two racks facing opposite ways (0° and 180°) can report the same aisle twice.
  const seen = new Set<string>();
  return out.filter((x) => { const k = [x.a, x.b].sort().join('|'); if (seen.has(k)) return false; seen.add(k); return true; });
}
