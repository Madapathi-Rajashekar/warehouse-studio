import type { Item, Project, Wall, Zone } from '../model/types';
import { catalogEntry, SITE_ZONE_KINDS } from '../model/catalog';
import { arrange } from './bulk';
import {
  bounds, boundsOverlap, difference, geomArea, intersect, isSelfIntersecting, polygonArea, rectangleSides,
  rectPolygon, toGeom, union, type Geom,
} from '../geometry/polygon';

export interface ZoneMetrics {
  id: string;
  name: string;
  /** Rectangle side lengths, or bounding box for irregular polygons. */
  length: number;
  width: number;
  isRectangle: boolean;
  /** Area of the zone polygon as drawn. */
  area: number;
  /** Portion inside the building outline. */
  inBuilding: number;
  outsideBuilding: number;
  /** Area shared with other zones (counted once in totals). */
  overlap: number;
  /** Item footprints inside this zone. */
  occupied: number;
  /** Item clearance envelopes inside this zone, excluding footprints. */
  clearance: number;
  /** Zone area not occupied by footprints or clearances. */
  free: number;
  pctOfBuilding: number;
  required?: number;
  /** allocated − required (positive = surplus). */
  delta?: number;
  storagePositions: number;
}

export interface ItemMetrics {
  id: string;
  footprint: number;
  totalFootprint: number;
  clearanceEnvelope: number;
}

export type WarningLevel = 'error' | 'warning' | 'info';
/** geometry: something in the drawing is wrong; assumption: a value has not been checked by the user. */
export type WarningKind = 'geometry' | 'assumption';
export interface SpaceWarning {
  level: WarningLevel;
  kind: WarningKind;
  message: string;
  ids: string[];
}

export interface SpaceReport {
  buildingArea: number;
  buildingPerimeter: number;
  buildingVolume: number;
  /** Union of all zones inside the building (no double counting). */
  allocated: number;
  /** Sum of zone areas inside the building (double counts overlaps). */
  allocatedSum: number;
  doubleCounted: number;
  unallocated: number;
  reservedArea: number;
  circulationZones: number;
  /** Union of item footprints inside the building. */
  occupied: number;
  clearance: number;
  /** Building area − occupied − clearance. */
  openFloor: number;
  storagePositions: number;
  /** Union of road / route pieces inside the building (circulation, not equipment). */
  routeArea: number;
  /** Objects on the floor, counting legacy quantity fields (see legacyQuantityItems). */
  equipmentCount: number;
  /** Items saved with quantity > 1 that are drawn once: their extra units are counted for capacity but not drawn. */
  legacyQuantityItems: number;
  /** Shared (aisle) clearance counted once even where neighbours' clearances overlap. */
  sharedClearance: number;
  zones: ZoneMetrics[];
  items: Record<string, ItemMetrics>;
  warnings: SpaceWarning[];
  unconfirmedItems: number;
}

export function itemFootprint(it: Item): ReturnType<typeof rectPolygon> {
  return rectPolygon(it.x, it.y, it.length, it.width, it.rotation);
}

/** Drawn interior wall as a thickness-aware rectangle along its centreline. */
export function wallPolygon(w: Wall) {
  const len = Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  const deg = (Math.atan2(w.b.y - w.a.y, w.b.x - w.a.x) * 180) / Math.PI;
  return rectPolygon((w.a.x + w.b.x) / 2, (w.a.y + w.b.y) / 2, len, w.thickness, deg);
}

export function itemClearancePolygon(it: Item) {
  const c = it.clearance ?? 0;
  return rectPolygon(it.x, it.y, it.length + 2 * c, it.width + 2 * c, it.rotation);
}

/** Wall openings (doors, windows, gates) do not take up floor area. */
/** Wall openings and vehicles (trucks, vans, cars) are not fixed floor footprint. */
export function countsAsFootprint(it: Item): boolean {
  const e = catalogEntry(it.type);
  return !e?.onWall && !e?.mobile && !e?.route;
}

/** Roads, forklift routes, walkways and crossings. */
export const isRoute = (it: Item) => !!catalogEntry(it.type)?.route;
/** Things that may legitimately stand on a route. */
const MAY_USE_ROUTE = new Set(['forklift', 'reach-truck', 'pallet-truck', 'trolley', 'long-trolley']);

export function computeSpace(p: Project): SpaceReport {
  const bPoly = p.building.outline;
  const bGeom = toGeom(bPoly);
  const buildingArea = geomArea(bGeom);
  const warnings: SpaceWarning[] = [];

  if (isSelfIntersecting(bPoly)) warnings.push({ level: 'error', kind: 'geometry', message: 'Building outline crosses itself — area is not reliable.', ids: ['building'] });

  // ---- Items
  const floorItems = p.items.filter(countsAsFootprint);
  const fpGeoms = new Map<string, Geom>();
  const clGeoms = new Map<string, Geom>();
  const items: Record<string, ItemMetrics> = {};
  for (const it of p.items) {
    const fp = itemFootprint(it);
    const g = toGeom(fp);
    fpGeoms.set(it.id, g);
    const cl = it.clearance ? toGeom(itemClearancePolygon(it)) : g;
    clGeoms.set(it.id, cl);
    const a = polygonArea(fp);
    items[it.id] = { id: it.id, footprint: a, totalFootprint: a * Math.max(1, it.quantity), clearanceEnvelope: geomArea(cl) };
  }
  const fpUnion = union(floorItems.map((i) => fpGeoms.get(i.id)!));
  const occGeom = intersect(fpUnion, bGeom);
  const clUnion = union(floorItems.map((i) => clGeoms.get(i.id)!));
  const clOnly = intersect(difference(clUnion, fpUnion), bGeom);
  const occupied = geomArea(occGeom);
  const clearance = geomArea(clOnly);
  const sharedItems = floorItems.filter((i) => i.clearance && i.clearanceMode === 'shared');
  const sharedClearance = sharedItems.length ? geomArea(intersect(difference(union(sharedItems.map((i) => clGeoms.get(i.id)!)), fpUnion), bGeom)) : 0;

  // Item-level checks
  const bb = new Map(p.items.map((i) => [i.id, bounds(itemFootprint(i))]));
  const bbCl = new Map(p.items.map((i) => [i.id, bounds(itemClearancePolygon(i))]));
  const bulkIds = new Set((p.groups ?? []).map((g) => g.id));
  const outsideByGroup = new Map<string, string[]>();
  for (const it of floorItems) {
    const g = fpGeoms.get(it.id)!;
    const outside = geomArea(g) - geomArea(intersect(g, bGeom));
    if (outside <= 1e-6) continue;
    if (it.groupId && bulkIds.has(it.groupId)) outsideByGroup.set(it.groupId, [...(outsideByGroup.get(it.groupId) ?? []), it.id]);
    else warnings.push({ level: 'error', kind: 'geometry', message: `${it.name} extends ${outside.toFixed(2)} m² outside the building.`, ids: [it.id] });
  }
  for (const [gid, ids] of outsideByGroup) {
    const g = p.groups.find((x) => x.id === gid)!;
    warnings.push({ level: 'error', kind: 'geometry', message: `${ids.length} unit(s) of “${g.name}” are outside the building.`, ids });
  }
  // Spacing vs clearance inside each bulk arrangement (pairs inside one group are not compared one by one).
  for (const g of p.groups ?? []) {
    const m = p.items.filter((i) => i.groupId === g.id);
    if (!m.length) continue;
    const r = arrange(m[0], g.layout, { x: g.x, y: g.y }, g.rotation);
    for (const w of r.warnings) if (w.level !== 'info') warnings.push({ level: 'warning', kind: 'geometry', message: `“${g.name}”: ${w.message}`, ids: m.map((i) => i.id) });
  }
  let missingClearance = 0;
  let clearanceConflicts = 0;
  for (let i = 0; i < floorItems.length; i++) {
    const a = floorItems[i];
    if (a.clearance === undefined && catalogEntry(a.type)?.category !== 'building') missingClearance++;
    for (let j = i + 1; j < floorItems.length; j++) {
      const b = floorItems[j];
      if (a.groupId && a.groupId === b.groupId) continue;
      if (boundsOverlap(bb.get(a.id)!, bb.get(b.id)!)) {
        const ov = geomArea(intersect(fpGeoms.get(a.id)!, fpGeoms.get(b.id)!));
        if (ov > 1e-6) {
          warnings.push({ level: 'error', kind: 'geometry', message: `${a.name} and ${b.name} overlap by ${ov.toFixed(2)} m².`, ids: [a.id, b.id] });
          continue;
        }
      }
      if ((a.clearance || b.clearance) && boundsOverlap(bbCl.get(a.id)!, bbCl.get(b.id)!)) {
        // 1. Nothing may stand inside another item's clearance.
        const ia = a.clearance ? geomArea(intersect(clGeoms.get(a.id)!, fpGeoms.get(b.id)!)) : 0;
        const ib = b.clearance ? geomArea(intersect(clGeoms.get(b.id)!, fpGeoms.get(a.id)!)) : 0;
        if (ia + ib > 1e-6) {
          clearanceConflicts++;
          warnings.push({ level: 'warning', kind: 'geometry', message: `${a.name} and ${b.name} stand inside each other's clearance (${(ia + ib).toFixed(2)} m²).`, ids: [a.id, b.id] });
          continue;
        }
        // 2. Exclusive clearance may not be shared with another item's clearance. Shared (aisle) clearances may overlap.
        const exclusive = (a.clearance && (a.clearanceMode ?? 'exclusive') === 'exclusive') || (b.clearance && (b.clearanceMode ?? 'exclusive') === 'exclusive');
        if (a.clearance && b.clearance && exclusive) {
          const ov = geomArea(intersect(clGeoms.get(a.id)!, clGeoms.get(b.id)!));
          if (ov > 1e-6) {
            clearanceConflicts++;
            warnings.push({ level: 'warning', kind: 'geometry', message: `Clearance areas of ${a.name} and ${b.name} overlap by ${ov.toFixed(2)} m². If this is a shared aisle, set both clearances to “shared”.`, ids: [a.id, b.id] });
          }
        }
      }
    }
  }
  // Drawn walls: they block equipment and clearances just like a library wall segment does.
  // Wall-to-wall joints are expected and not reported.
  for (const w of p.walls ?? []) {
    const wp = wallPolygon(w);
    if (Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) < 1e-6) continue;
    const wg = toGeom(wp);
    const wb = bounds(wp);
    const outside = geomArea(wg) - geomArea(intersect(wg, bGeom));
    if (outside > 1e-6) warnings.push({ level: 'error', kind: 'geometry', message: `A drawn wall extends ${outside.toFixed(2)} m² outside the building.`, ids: [w.id] });
    for (const it of floorItems) {
      if (catalogEntry(it.type)?.category === 'building') continue;
      if (boundsOverlap(wb, bb.get(it.id)!)) {
        const ov = geomArea(intersect(wg, fpGeoms.get(it.id)!));
        if (ov > 1e-6) {
          warnings.push({ level: 'error', kind: 'geometry', message: `A drawn wall runs through ${it.name} (${ov.toFixed(2)} m²).`, ids: [w.id, it.id] });
          continue;
        }
      }
      if (it.clearance && boundsOverlap(wb, bbCl.get(it.id)!)) {
        const ov = geomArea(intersect(wg, clGeoms.get(it.id)!));
        if (ov > 1e-6) warnings.push({ level: 'warning', kind: 'geometry', message: `A drawn wall stands inside the clearance of ${it.name} (${ov.toFixed(2)} m²).`, ids: [w.id, it.id] });
      }
    }
  }
  if (missingClearance) warnings.push({ level: 'info', kind: 'assumption', message: `${missingClearance} item(s) have no clearance specified — clearance space is not included for them.`, ids: [] });
  void clearanceConflicts;
  // Routes: circulation space. Equipment standing on a route blocks it.
  const routes = p.items.filter(isRoute);
  const routeGeoms = routes.map((r) => ({ r, g: fpGeoms.get(r.id)!, b: bounds(itemFootprint(r)) }));
  const routeArea = routes.length ? geomArea(intersect(union(routeGeoms.map((x) => x.g)), bGeom)) : 0;
  const blocked = new Map<string, string[]>();
  for (const it of floorItems) {
    if (MAY_USE_ROUTE.has(it.type)) continue;
    const ib = bb.get(it.id)!;
    for (const { r, g, b } of routeGeoms) {
      if (!boundsOverlap(ib, b)) continue;
      if (geomArea(intersect(fpGeoms.get(it.id)!, g)) > 1e-6) {
        const key = it.groupId && bulkIds.has(it.groupId) ? `g:${it.groupId}|${r.id}` : `${it.id}|${r.id}`;
        blocked.set(key, [...(blocked.get(key) ?? []), it.id]);
      }
    }
  }
  for (const [key, ids] of blocked) {
    const rid = key.split('|')[1];
    const r = routes.find((x) => x.id === rid)!;
    const first = p.items.find((i) => i.id === ids[0])!;
    const what = key.startsWith('g:') ? `${ids.length} unit(s) of “${p.groups.find((g) => `g:${g.id}` === key.split('|')[0])?.name}”` : first.name;
    warnings.push({ level: 'warning', kind: 'geometry', message: `${what} stand${ids.length > 1 || key.startsWith('g:') ? '' : 's'} on the ${r.name.toLowerCase()} and block it.`, ids: [...ids, r.id] });
  }
  const legacy = p.items.filter((i) => i.quantity > 1 && !(i.groupId && p.groups?.some((g) => g.id === i.groupId)));
  if (legacy.length) warnings.push({ level: 'warning', kind: 'assumption', message: `${legacy.length} object(s) stand for several units but are drawn once (old quantity field). Their extra units count for staffing and storage but not for floor area. Use “Place all units” to draw them.`, ids: legacy.map((i) => i.id) });
  const unconfirmedItems = p.items.filter((i) => i.dimSource === 'unconfirmed').length;
  if (unconfirmedItems) warnings.push({ level: 'info', kind: 'assumption', message: `${unconfirmedItems} item(s) use unconfirmed catalogue dimensions.`, ids: p.items.filter((i) => i.dimSource === 'unconfirmed').map((i) => i.id) });

  // ---- Zones
  const zGeoms = p.zones.map((z) => ({ z, g: toGeom(z.polygon), inB: intersect(toGeom(z.polygon), bGeom) }));
  const zones: ZoneMetrics[] = zGeoms.map(({ z, g, inB }) => zoneMetrics(z, g, inB, zGeoms, occGeom, clOnly, buildingArea, p.items));
  for (const zm of zones) {
    const z = p.zones.find((x) => x.id === zm.id)!;
    if (isSelfIntersecting(z.polygon)) warnings.push({ level: 'error', kind: 'geometry', message: `Zone “${z.name}” outline crosses itself — area is not reliable.`, ids: [z.id] });
    if (zm.outsideBuilding > 1e-6 && !SITE_ZONE_KINDS.includes(z.kind)) warnings.push({ level: 'error', kind: 'geometry', message: `Zone “${z.name}” extends ${zm.outsideBuilding.toFixed(2)} m² outside the building (excluded from totals).`, ids: [z.id] });
    if (zm.delta !== undefined && zm.delta < -1e-6) warnings.push({ level: 'warning', kind: 'geometry', message: `Zone “${z.name}” is ${(-zm.delta).toFixed(1)} m² below its required area.`, ids: [z.id] });
  }
  for (let i = 0; i < zGeoms.length; i++) {
    for (let j = i + 1; j < zGeoms.length; j++) {
      const ov = geomArea(intersect(zGeoms[i].inB, zGeoms[j].inB));
      if (ov > 1e-6) warnings.push({ level: 'warning', kind: 'geometry', message: `Zones “${zGeoms[i].z.name}” and “${zGeoms[j].z.name}” overlap by ${ov.toFixed(2)} m² — counted once in the allocated total.`, ids: [zGeoms[i].z.id, zGeoms[j].z.id] });
    }
  }

  const allocUnion = union(zGeoms.map((x) => x.inB));
  const allocated = geomArea(allocUnion);
  const allocatedSum = zGeoms.reduce((s, x) => s + geomArea(x.inB), 0);
  const kindUnion = (k: string) => geomArea(union(zGeoms.filter((x) => x.z.kind === k).map((x) => x.inB)));

  return {
    buildingArea,
    buildingPerimeter: bPoly.reduce((s, pt, i) => s + Math.hypot(bPoly[(i + 1) % bPoly.length].x - pt.x, bPoly[(i + 1) % bPoly.length].y - pt.y), 0),
    buildingVolume: buildingArea * p.building.clearHeight,
    allocated,
    allocatedSum,
    doubleCounted: allocatedSum - allocated,
    unallocated: Math.max(0, buildingArea - allocated),
    reservedArea: kindUnion('reserved'),
    circulationZones: kindUnion('circulation'),
    occupied,
    clearance,
    openFloor: Math.max(0, buildingArea - occupied - clearance),
    storagePositions: p.items.reduce((s, i) => s + (i.storagePositions ?? 0) * i.quantity, 0),
    routeArea,
    equipmentCount: floorItems.reduce((s, i) => s + Math.max(1, i.quantity), 0),
    legacyQuantityItems: legacy.length,
    sharedClearance,
    zones,
    items,
    warnings,
    unconfirmedItems,
  };
}

function zoneMetrics(
  z: Zone, g: Geom, inB: Geom, all: { z: Zone; inB: Geom }[], occ: Geom, cl: Geom, buildingArea: number, items: Item[],
): ZoneMetrics {
  const area = geomArea(g);
  const inBuilding = geomArea(inB);
  const others = union(all.filter((o) => o.z.id !== z.id).map((o) => o.inB));
  const overlap = geomArea(intersect(inB, others));
  const occupied = geomArea(intersect(inB, occ));
  const clearance = geomArea(intersect(inB, cl));
  const sides = rectangleSides(z.polygon);
  const b = bounds(z.polygon);
  const zb = b;
  const storagePositions = items
    .filter((i) => i.storagePositions && i.x >= zb.minX && i.x <= zb.maxX && i.y >= zb.minY && i.y <= zb.maxY)
    .filter((i) => geomArea(intersect(toGeom(itemFootprint(i)), inB)) > 0.5 * polygonArea(itemFootprint(i)))
    .reduce((s, i) => s + (i.storagePositions ?? 0) * i.quantity, 0);
  return {
    id: z.id,
    name: z.name,
    length: sides ? sides.length : b.width,
    width: sides ? sides.width : b.height,
    isRectangle: !!sides,
    area,
    inBuilding,
    outsideBuilding: area - inBuilding,
    overlap,
    occupied,
    clearance,
    free: Math.max(0, inBuilding - occupied - clearance),
    pctOfBuilding: buildingArea > 0 ? inBuilding / buildingArea : 0,
    required: z.requiredArea,
    delta: z.requiredArea !== undefined ? inBuilding - z.requiredArea : undefined,
    storagePositions,
  };
}
