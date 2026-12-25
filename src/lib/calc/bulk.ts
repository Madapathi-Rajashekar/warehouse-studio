import type { BulkLayout, ItemGroup, Pt } from '../model/types';
import { bounds, pointInPolygon, rectPolygon } from '../geometry/polygon';

/**
 * Bulk arrangement: one unit repeated in rows and columns.
 *
 * Local frame: the arrangement's top-left corner is (0, 0); columns run along +x, rows along +y.
 * World = anchor + R(rotation) · local. Units are never resized and gaps are never reduced to make
 * them fit: anything that does not fit is reported as overflow.
 */

export interface BulkUnit {
  /** Unit length along its own X axis (m). */
  length: number;
  /** Unit width along its own Y axis (m). */
  width: number;
  /** Clearance each side (m), if the user set one. */
  clearance?: number;
  clearanceMode?: 'exclusive' | 'shared';
}

export interface BulkSlot {
  /** Centre in plan metres. */
  x: number;
  y: number;
  /** Unit rotation in degrees (group rotation + orientation). */
  rotation: number;
  row: number;
  col: number;
  /** Inside the target zone (always true when no zone is set). */
  inZone: boolean;
  inBuilding: boolean;
  /** Becomes a placed object: fits, or "fit within zone" is off. */
  placed: boolean;
}

export interface BulkResult {
  requested: number;
  placed: number;
  overflow: number;
  columns: number;
  rows: number;
  /** Unit size as laid out (after orientation). */
  cellW: number;
  cellD: number;
  unitArea: number;
  /** Sum of the physical footprints of the placed units. */
  equipmentArea: number;
  /** Width × depth of the arrangement for the requested quantity, including gaps and aisles. */
  requiredWidth: number;
  requiredDepth: number;
  arrangementArea: number;
  /** Cross-aisle area inside the arrangement (shared circulation, counted once). */
  aisleArea: number;
  /** Arrangement area that is neither footprint nor cross aisle (row and column gaps, empty end of last row). */
  gapArea: number;
  /** Arrangement corners in plan metres (rotated rectangle). */
  outline: Pt[];
  slots: BulkSlot[];
  warnings: { level: 'error' | 'warning' | 'info'; message: string }[];
}

export const DEFAULT_LAYOUT: BulkLayout = {
  quantity: 10,
  columns: 0,
  orientation: 0,
  spacingX: 0.3,
  spacingY: 0.3,
  aisleWidth: 0,
  aisleEvery: 0,
  fitWithinZone: false,
};

const rad = (d: number) => (d * Math.PI) / 180;

export function toWorld(anchor: Pt, rotationDeg: number, p: Pt): Pt {
  const c = Math.cos(rad(rotationDeg)), s = Math.sin(rad(rotationDeg));
  return { x: anchor.x + p.x * c - p.y * s, y: anchor.y + p.x * s + p.y * c };
}

export function toLocal(anchor: Pt, rotationDeg: number, p: Pt): Pt {
  const c = Math.cos(rad(rotationDeg)), s = Math.sin(rad(rotationDeg));
  const dx = p.x - anchor.x, dy = p.y - anchor.y;
  return { x: dx * c + dy * s, y: -dx * s + dy * c };
}

/** Gap below row r (between row r and row r + 1). */
export function rowGap(layout: BulkLayout, r: number) {
  return layout.aisleEvery > 0 && layout.aisleWidth > 0 && (r + 1) % layout.aisleEvery === 0 ? layout.aisleWidth : layout.spacingY;
}

/** Columns chosen automatically: fill the zone's width if there is one, otherwise a roughly square block. */
export function autoColumns(unit: BulkUnit, layout: BulkLayout, availableWidth?: number) {
  const cw = layout.orientation === 90 ? unit.width : unit.length;
  const cd = layout.orientation === 90 ? unit.length : unit.width;
  const q = Math.max(1, layout.quantity);
  if (availableWidth !== undefined && availableWidth > 0) {
    return Math.max(1, Math.min(q, Math.floor((availableWidth + layout.spacingX + 1e-9) / (cw + layout.spacingX))));
  }
  return Math.max(1, Math.min(q, Math.ceil(Math.sqrt((q * (cd + layout.spacingY)) / (cw + layout.spacingX)))));
}

export function arrange(
  unit: BulkUnit,
  layout: BulkLayout,
  anchor: Pt,
  rotation: number,
  opts: { zone?: Pt[]; building?: Pt[] } = {},
): BulkResult {
  const warnings: BulkResult['warnings'] = [];
  const q = Math.max(0, Math.floor(layout.quantity));
  const cw = layout.orientation === 90 ? unit.width : unit.length;
  const cd = layout.orientation === 90 ? unit.length : unit.width;
  const sx = Math.max(0, layout.spacingX), sy = Math.max(0, layout.spacingY);

  // Width available inside the zone along the arrangement's rows, measured from the anchor.
  let zoneWidth: number | undefined;
  let zoneDepth: number | undefined;
  if (opts.zone && opts.zone.length >= 3) {
    const loc = opts.zone.map((p) => toLocal(anchor, rotation, p));
    const b = bounds(loc);
    zoneWidth = b.maxX - Math.max(0, b.minX);
    zoneDepth = b.maxY - Math.max(0, b.minY);
  }
  const columns = layout.columns > 0 ? Math.min(Math.floor(layout.columns), Math.max(1, q)) : autoColumns(unit, { ...layout, quantity: q }, zoneWidth);
  const rows = q > 0 ? Math.ceil(q / columns) : 0;

  const rowY: number[] = [];
  let y = 0, aisleArea = 0;
  const requiredWidth = q > 0 ? Math.min(q, columns) * cw + (Math.min(q, columns) - 1) * sx : 0;
  for (let r = 0; r < rows; r++) {
    rowY.push(y);
    y += cd;
    if (r < rows - 1) {
      const g = rowGap(layout, r);
      if (g !== sy) aisleArea += g * requiredWidth;
      y += g;
    }
  }
  const requiredDepth = rows ? y : 0;

  const unitRot = (((rotation + layout.orientation) % 360) + 360) % 360;
  const slots: BulkSlot[] = [];
  for (let k = 0; k < q; k++) {
    const r = Math.floor(k / columns), c = k % columns;
    const local = { x: c * (cw + sx) + cw / 2, y: rowY[r] + cd / 2 };
    const w = toWorld(anchor, rotation, local);
    const corners = rectPolygon(w.x, w.y, unit.length, unit.width, unitRot);
    const inside = (poly?: Pt[]) => !poly || poly.length < 3 || ([...corners, w].every((p) => pointInPolygon(p, poly) || onEdge(p, poly)));
    const inZone = inside(opts.zone);
    const inBuilding = inside(opts.building);
    slots.push({ x: w.x, y: w.y, rotation: unitRot, row: r, col: c, inZone, inBuilding, placed: layout.fitWithinZone && opts.zone ? inZone : true });
  }

  const placed = slots.filter((s) => s.placed).length;
  const unitArea = unit.length * unit.width;
  const arrangementArea = requiredWidth * requiredDepth;
  const outline = [
    { x: 0, y: 0 }, { x: requiredWidth, y: 0 }, { x: requiredWidth, y: requiredDepth }, { x: 0, y: requiredDepth },
  ].map((p) => toWorld(anchor, rotation, p));

  const overflow = q - placed;
  if (opts.zone && zoneWidth !== undefined && zoneDepth !== undefined) {
    if (requiredWidth > zoneWidth + 1e-6 || requiredDepth > zoneDepth + 1e-6) {
      warnings.push({
        level: layout.fitWithinZone ? 'warning' : 'error',
        message: `Needs ${requiredWidth.toFixed(2)} × ${requiredDepth.toFixed(2)} m; the zone offers ${Math.max(0, zoneWidth).toFixed(2)} × ${Math.max(0, zoneDepth).toFixed(2)} m from this corner.`,
      });
    }
    const outZone = slots.filter((s) => !s.inZone).length;
    if (layout.fitWithinZone && overflow > 0) {
      warnings.push({ level: 'warning', message: `${overflow} of ${q} do not fit inside the zone and were not placed.` });
    } else if (!layout.fitWithinZone && outZone > 0) {
      warnings.push({ level: 'error', message: `${outZone} of ${q} stick out of the zone. Turn on “Fit within zone” to place only those that fit.` });
    }
  }
  const outB = slots.filter((s) => s.placed && !s.inBuilding).length;
  if (opts.building && outB > 0) warnings.push({ level: 'error', message: `${outB} placed unit${outB > 1 ? 's are' : ' is'} outside the building.` });
  const c = unit.clearance ?? 0;
  if (c > 0) {
    const minGap = unit.clearanceMode === 'shared' ? c : 2 * c;
    const tight = [sx < minGap - 1e-9 && columns > 1 ? `spacing along rows ${sx} m` : '', sy < minGap - 1e-9 && rows > 1 ? `row spacing ${sy} m` : ''].filter(Boolean);
    if (tight.length) {
      warnings.push({
        level: 'warning',
        message: unit.clearanceMode === 'shared'
          ? `${tight.join(' and ')} is less than the ${c} m shared clearance, so neighbours stand inside each other's clearance.`
          : `${tight.join(' and ')} is less than twice the ${c} m exclusive clearance (${minGap} m), so clearances overlap.`,
      });
    }
  }
  return {
    requested: q,
    placed,
    overflow,
    columns: q ? columns : 0,
    rows,
    cellW: cw,
    cellD: cd,
    unitArea,
    equipmentArea: placed * unitArea,
    requiredWidth,
    requiredDepth,
    arrangementArea,
    aisleArea,
    gapArea: Math.max(0, arrangementArea - q * unitArea - aisleArea),
    outline,
    slots,
    warnings,
  };
}

function onEdge(p: Pt, poly: Pt[]) {
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length];
    const cross = (b.x - a.x) * (p.y - a.y) - (b.y - a.y) * (p.x - a.x);
    const len = Math.hypot(b.x - a.x, b.y - a.y) || 1;
    if (Math.abs(cross) / len > 1e-6) continue;
    const dot = (p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y);
    if (dot >= -1e-9 && dot <= len * len + 1e-9) return true;
  }
  return false;
}

/** Centre of the arrangement, used to rotate a group in place. */
export function groupCentre(g: ItemGroup, r: BulkResult): Pt {
  return toWorld({ x: g.x, y: g.y }, g.rotation, { x: r.requiredWidth / 2, y: r.requiredDepth / 2 });
}

/** New anchor after rotating the arrangement by `deg` around its centre. */
export function rotateAnchor(g: ItemGroup, r: BulkResult, deg: number): { x: number; y: number; rotation: number } {
  const c = groupCentre(g, r);
  const rot = (((g.rotation + deg) % 360) + 360) % 360;
  const off = toWorld({ x: 0, y: 0 }, rot, { x: r.requiredWidth / 2, y: r.requiredDepth / 2 });
  return { x: c.x - off.x, y: c.y - off.y, rotation: rot };
}
