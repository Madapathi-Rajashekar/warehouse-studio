import type { Item, Project, Pt, Zone, ZoneKind } from './types';
import { bounds, centroid, pointInPolygon, polygonArea, rectPolygon } from '../geometry/polygon';

/**
 * The goods flow, in the order a pallet moves through the building. The guided tour, its video
 * and the walking staff always follow this order. Each step is found from its zone, or, when no zone of
 * that kind is drawn, from the equipment that does the work. A step with neither is reported as missing
 * rather than skipped silently.
 */
export interface FlowStepDef {
  key: string;
  caption: string;
  zones: ZoneKind[];
  items: string[];
}

export const PROCESS_FLOW: FlowStepDef[] = [
  { key: 'inbound', caption: 'Unloading', zones: ['inbound'], items: [] },
  { key: 'receiving', caption: 'Receiving', zones: ['receiving'], items: ['receiving-desk'] },
  { key: 'qc', caption: 'Quality check', zones: ['qc'], items: ['qc-station'] },
  { key: 'storage', caption: 'Pallet storage', zones: ['storage'], items: ['pallet-rack', 'pallet-rack-double'] },
  { key: 'picking', caption: 'Picking', zones: ['picking'], items: ['shelving-rack', 'bin-rack'] },
  { key: 'packing', caption: 'Packing', zones: ['packing'], items: ['packing-bench'] },
  { key: 'dispatch', caption: 'Dispatch staging', zones: ['dispatch', 'outbound'], items: [] },
];

export interface FlowStep {
  key: string;
  caption: string;
  /** Where the step happens (centre of its zone or equipment), or undefined when it is missing. */
  at?: Pt;
  /** Outline used for the camera framing: the zone, or the bounding box of the equipment. */
  area?: Pt[];
  source?: { kind: 'zone'; zone: Zone } | { kind: 'items'; count: number };
  objects: number;
}

const dist = (a: Pt, b: Pt) => Math.hypot(a.x - b.x, a.y - b.y);

/** Resolve every process step against the layout, picking the candidate nearest the previous step. */
export function processFlow(p: Project, start?: Pt): FlowStep[] {
  const outline = p.building.outline;
  const inside = (it: Item) => pointInPolygon({ x: it.x, y: it.y }, outline);
  const zones = p.zones.filter((z) => z.visible && z.polygon.length >= 3 && polygonArea(z.polygon) >= 2);
  const used = new Set<string>();
  let prev = start ?? centroid(outline);
  const out: FlowStep[] = [];
  for (const def of PROCESS_FLOW) {
    const candidates = zones.filter((z) => def.zones.includes(z.kind) && !used.has(z.id));
    let step: FlowStep = { key: def.key, caption: def.caption, objects: 0 };
    if (candidates.length) {
      // Nearest to where the goods just were; the larger area wins a near tie.
      const z = candidates.reduce((best, c) => {
        const d = dist(centroid(c.polygon), prev) - Math.sqrt(polygonArea(c.polygon)) * 0.25;
        const bd = dist(centroid(best.polygon), prev) - Math.sqrt(polygonArea(best.polygon)) * 0.25;
        return d < bd ? c : best;
      });
      used.add(z.id);
      step = { ...step, at: centroid(z.polygon), area: z.polygon, source: { kind: 'zone', zone: z }, objects: p.items.filter((i) => pointInPolygon({ x: i.x, y: i.y }, z.polygon)).length };
    } else if (def.items.length) {
      const items = p.items.filter((i) => def.items.includes(i.type) && inside(i));
      if (items.length) {
        const b = bounds(items.flatMap((i) => rectPolygon(i.x, i.y, i.length, i.width, i.rotation)));
        const area = rectPolygon(b.minX + b.width / 2, b.minY + b.height / 2, Math.max(b.width, 1), Math.max(b.height, 1), 0);
        step = { ...step, at: centroid(area), area, source: { kind: 'items', count: items.length }, objects: items.length };
      }
    }
    if (step.at) prev = step.at;
    out.push(step);
  }
  return out;
}
