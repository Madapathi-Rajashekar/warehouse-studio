import type { Project } from '../model/types';
import { computeSpace, itemFootprint } from '../calc/space';
import { computePlan, layoutFacts } from '../calc/engine';
import { INPUT_KEYS, inputDef, inputStatus } from '../calc/inputs';
import { DISCLAIMER, PRODUCT } from '@/config';
import { bounds, centroid, polygonArea } from '../geometry/polygon';
import { catalogEntry } from '../model/catalog';
import { exportRefs } from './exportRefs';
import { flatten } from './capture';

export const slug = (s: string) => s.replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toLowerCase() || 'project';

export function download(name: string, data: Blob | string, type = 'application/octet-stream') {
  const blob = typeof data === 'string' ? new Blob([data], { type }) : data;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
const dataUrlToBlob = async (u: string) => (await fetch(u)).blob();

export function exportJSON(p: Project) {
  download(`${slug(p.name)}.${PRODUCT.fileExt}`, JSON.stringify(p, null, 2), 'application/json');
}

export async function exportPNG(p: Project) {
  const st = exportRefs.stage;
  if (!st) throw new Error('Switch to the 2D plan view to export a PNG.');
  exportRefs.fit2d?.();
  await new Promise((r) => setTimeout(r, 120));
  download(`${slug(p.name)}-plan.png`, await dataUrlToBlob(st.toDataURL({ pixelRatio: 3 })));
}

export async function export3DSnapshot(p: Project) {
  const gl = exportRefs.gl;
  if (!gl) throw new Error('Switch to a 3D view to export a snapshot.');
  download(`${slug(p.name)}-3d.png`, await dataUrlToBlob(flatten(gl.domElement)));
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

/** Vector floor plan in true metres (1 SVG user unit = 1 m). */
export function planSVG(p: Project, opts: { widthMm?: number } = {}): string {
  const b = bounds(p.building.outline);
  const pad = 6;
  const W = b.width + pad * 2, H = b.height + pad * 2;
  const pts = (arr: { x: number; y: number }[]) => arr.map((q) => `${q.x},${q.y}`).join(' ');
  const out: string[] = [];
  const width = opts.widthMm ? `${opts.widthMm}mm` : `${W * 10}`;
  const height = opts.widthMm ? `${(opts.widthMm * H) / W}mm` : `${H * 10}`;
  out.push(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="${b.minX - pad} ${b.minY - pad} ${W} ${H}" width="${width}" height="${height}" font-family="Helvetica, Arial, sans-serif">`);
  out.push(`<rect x="${b.minX - pad}" y="${b.minY - pad}" width="${W}" height="${H}" fill="#fff"/>`);
  out.push(`<polygon points="${pts(p.building.outline)}" fill="${p.building.floorColor}" fill-opacity="0.5" stroke="#343a40" stroke-width="${p.building.wallThickness}"/>`);
  for (const z of p.zones.filter((z) => z.visible)) {
    const c = centroid(z.polygon);
    out.push(`<polygon points="${pts(z.polygon)}" fill="${z.color}" fill-opacity="0.8" stroke="#868e96" stroke-width="0.08"/>`);
    out.push(`<text x="${c.x}" y="${c.y}" font-size="0.9" text-anchor="middle" fill="#212529"><tspan font-weight="bold">${esc(z.name)}</tspan><tspan x="${c.x}" dy="1.1">${polygonArea(z.polygon).toFixed(1)} m²</tspan></text>`);
  }
  for (const w of p.walls) out.push(`<line x1="${w.a.x}" y1="${w.a.y}" x2="${w.b.x}" y2="${w.b.y}" stroke="#495057" stroke-width="${w.thickness}"/>`);
  for (const it of p.items) {
    const onWall = catalogEntry(it.type)?.onWall;
    out.push(`<polygon points="${pts(itemFootprint(it))}" fill="${onWall ? '#fff' : it.color}" fill-opacity="0.9" stroke="${onWall ? it.color : '#343a40'}" stroke-width="${onWall ? 0.15 : 0.04}"><title>${esc(it.name)} ${it.length}×${it.width} m</title></polygon>`);
    if (it.label) out.push(`<text x="${it.x}" y="${it.y + it.width / 2 + 0.9}" font-size="0.7" font-weight="bold" text-anchor="middle" fill="#1d1d1f">${esc(it.label)}</text>`);
  }
  out.push(annotationsSVG(p));
  // Overall dimensions
  out.push(`<g stroke="#495057" stroke-width="0.06" fill="#495057" font-size="1">`);
  out.push(`<line x1="${b.minX}" y1="${b.minY - 3}" x2="${b.maxX}" y2="${b.minY - 3}"/><text x="${(b.minX + b.maxX) / 2}" y="${b.minY - 3.4}" text-anchor="middle" stroke="none">${b.width.toFixed(2)} m</text>`);
  out.push(`<line x1="${b.minX - 3}" y1="${b.minY}" x2="${b.minX - 3}" y2="${b.maxY}"/><text x="${b.minX - 3.4}" y="${(b.minY + b.maxY) / 2}" text-anchor="middle" stroke="none" transform="rotate(-90 ${b.minX - 3.4} ${(b.minY + b.maxY) / 2})">${b.height.toFixed(2)} m</text>`);
  // Scale bar 10 m
  out.push(`<rect x="${b.minX}" y="${b.maxY + 2.5}" width="10" height="0.4" fill="#212529" stroke="none"/><text x="${b.minX + 10.5}" y="${b.maxY + 2.95}" stroke="none">10 m</text>`);
  out.push(`<text x="${b.maxX}" y="${b.maxY + 2.95}" text-anchor="end" stroke="none">${esc(p.name)} · ${new Date().toLocaleDateString('en-GB')}</text>`);
  out.push(`</g></svg>`);
  return out.join('\n');
}

export function exportSVG(p: Project) {
  download(`${slug(p.name)}-plan.svg`, planSVG(p), 'image/svg+xml');
}

/** Opens a print-ready page at a chosen paper scale (e.g. 1:200 on A3) → print or "Save as PDF". */
export function printPlan(p: Project, scaleDenominator: number) {
  const b = bounds(p.building.outline);
  const widthMm = ((b.width + 12) * 1000) / scaleDenominator;
  const r = computeSpace(p);
  const rows = r.zones.map((z) => `<tr><td>${esc(z.name)}</td><td>${z.length.toFixed(2)} × ${z.width.toFixed(2)}</td><td style="text-align:right">${z.inBuilding.toFixed(1)}</td><td style="text-align:right">${(z.pctOfBuilding * 100).toFixed(1)} %</td><td style="text-align:right">${z.required?.toFixed(1) ?? '—'}</td></tr>`).join('');
  const w = window.open('', '_blank');
  if (!w) throw new Error('Pop-up blocked — allow pop-ups to print.');
  w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(p.name)} – floor plan 1:${scaleDenominator}</title>
  <style>body{font:11px Helvetica,Arial;margin:12mm}table{border-collapse:collapse;margin-top:6mm}td,th{border-bottom:1px solid #ddd;padding:2px 6px;text-align:left}@page{size:auto;margin:10mm}</style></head><body>
  <h2 style="margin:0 0 2mm">${esc(p.name)} — floor plan, scale 1:${scaleDenominator} (when printed at 100 %)</h2>
  <div>Building ${r.buildingArea.toFixed(1)} m² · allocated ${r.allocated.toFixed(1)} m² · unallocated ${r.unallocated.toFixed(1)} m² · planning estimate, not a certified drawing</div>
  ${planSVG(p, { widthMm })}
  <table><tr><th>Zone</th><th>L × W (m)</th><th>Area m²</th><th>% building</th><th>Required m²</th></tr>${rows}</table>
  <script>setTimeout(()=>print(),300)</script></body></html>`);
  w.document.close();
}

const csv = (rows: (string | number | undefined)[][]) =>
  rows.map((r) => r.map((v) => (v === undefined ? '' : typeof v === 'number' ? String(Math.round(v * 1000) / 1000) : `"${String(v).replace(/"/g, '""')}"`)).join(',')).join('\n');

export function exportMeasurementsCSV(p: Project) {
  const r = computeSpace(p);
  const rows: (string | number | undefined)[][] = [
    ['Section', 'Name', 'Type', 'Length m', 'Width m', 'Area m²', 'In building m²', 'Overlap m²', 'Occupied m²', 'Clearance m²', '% of building', 'Required m²', 'Delta m²'],
    ['Building', p.name, '', bounds(p.building.outline).width, bounds(p.building.outline).height, r.buildingArea, r.buildingArea, '', r.occupied, r.clearance, 1, '', ''],
  ];
  for (const z of r.zones) {
    const zz = p.zones.find((x) => x.id === z.id)!;
    rows.push(['Zone', z.name, zz.kind, z.length, z.width, z.area, z.inBuilding, z.overlap, z.occupied, z.clearance, z.pctOfBuilding, z.required, z.delta]);
  }
  for (const it of p.items) {
    const m = r.items[it.id];
    rows.push(['Item', it.name, it.type, it.length, it.width, m.totalFootprint, '', '', '', '', '', '', '']);
  }
  rows.push([], ['Totals'], ['Allocated (union)', r.allocated], ['Allocated (sum, double-counted)', r.allocatedSum], ['Unallocated to zones', r.unallocated], ['Open floor (no equipment or clearance)', r.openFloor], ['Equipment objects', r.equipmentCount], ['Occupied by equipment', r.occupied], ['Clearance', r.clearance], ['Shared aisle clearance (within clearance)', r.sharedClearance], ['Storage positions', r.storagePositions], ['Decorative annotations (not counted)', p.annotations?.length ?? 0]);
  download(`${slug(p.name)}-measurements.csv`, csv(rows), 'text/csv');
}

export async function exportExcel(p: Project) {
  const ExcelJS = (await import('exceljs')).default;
  const wb = new ExcelJS.Workbook();
  const r = computeSpace(p);
  const f = layoutFacts(p, r), c = computePlan(p.inputs, f);
  const z = wb.addWorksheet('Zones');
  z.addRow(['Zone', 'Kind', 'Length m', 'Width m', 'Area m²', 'In building m²', 'Overlap m²', '% building', 'Required m²', 'Delta m²']).font = { bold: true };
  for (const m of r.zones) z.addRow([m.name, p.zones.find((x) => x.id === m.id)?.kind, m.length, m.width, m.area, m.inBuilding, m.overlap, m.pctOfBuilding, m.required, m.delta]);
  z.addRow([]);
  z.addRow(['Building', '', '', '', r.buildingArea]);
  z.addRow(['Allocated (union)', '', '', '', r.allocated]);
  z.addRow(['Unallocated', '', '', '', r.unallocated]);
  const it = wb.addWorksheet('Items');
  it.addRow(['Name', 'Type', 'Label', 'Arrangement', 'X m', 'Y m', 'Length m', 'Width m', 'Height m', 'Rotation °', 'Qty', 'Unit cost €', 'Dimension source', 'Notes']).font = { bold: true };
  for (const i of p.items) it.addRow([i.name, i.type, i.label ?? '', p.groups?.find((g) => g.id === i.groupId)?.name ?? '', i.x, i.y, i.length, i.width, i.height, i.rotation, i.quantity, i.unitCost, i.dimSource, i.notes]);
  const ar = wb.addWorksheet('Arrangements');
  ar.addRow(['Arrangement', 'Unit type', 'Requested', 'Placed', 'Columns', 'Orientation °', 'Gap along row m', 'Gap between rows m', 'Aisle m', 'Aisle every N rows', 'Zone', 'Fit within zone']).font = { bold: true };
  for (const g of p.groups ?? []) ar.addRow([g.name, g.type, g.layout.quantity, p.items.filter((i) => i.groupId === g.id).length, g.layout.columns || 'auto', g.layout.orientation, g.layout.spacingX, g.layout.spacingY, g.layout.aisleWidth, g.layout.aisleEvery, p.zones.find((z) => z.id === g.layout.zoneId)?.name ?? '', g.layout.fitWithinZone ? 'yes' : 'no']);
  const s = wb.addWorksheet('Workforce');
  s.addRow([DISCLAIMER]);
  s.addRow(['Process', 'Unit', 'Average day', 'Peak day', 'Minutes each', 'Staff (FTE)', 'People at once, peak', 'Stations needed', 'Stations drawn']).font = { bold: true };
  for (const x of c.processes) s.addRow([x.name, x.unit, x.volume, x.peakVolume, x.minutes, x.fte, x.peakPeople, x.station ? x.stationsNeeded : '', x.station ? x.stationsDrawn : '']);
  s.addRow(['Indirect', '', '', '', '', c.indirectFte]);
  s.addRow(['Total', '', '', '', '', c.totalFte]).font = { bold: true };
  const cap = wb.addWorksheet('Capacity');
  cap.addRow(['Resource', 'Have', 'Needed on a peak day', 'Unit', 'Have ÷ needed']).font = { bold: true };
  for (const l of c.limits) cap.addRow([l.name, l.have, l.need, l.unit, l.ratio]);
  const fi = wb.addWorksheet('Finance'), F = c.finance;
  fi.addRow(['Yearly cost', '€']).font = { bold: true };
  for (const [k, v] of [['Direct labour', F.labourDirect], ['Indirect labour', F.labourIndirect], ['Rent', F.rent], ['Electricity', F.energy], ['Lift trucks', F.trucks], ['Write-off', F.writeOff], ['Packaging', F.consumables], ['Entered yearly costs', F.entered], ['Insurance, IT and other', F.other], ['Total', F.total], ['Cost per order', F.perOrder], ['Cost per m²', F.perM2], ['Income', F.income], ['Result', F.result], ['Investment', F.investment], ['Break-even orders per day', F.breakEvenPerDay ?? 'not reachable']] as const) fi.addRow([k, v]);
  const as = wb.addWorksheet('Assumptions');
  as.addRow(['Input', 'Value', 'Unit', 'Status', 'Source']).font = { bold: true };
  for (const k of INPUT_KEYS) { const d = inputDef(k), v = p.inputs[k]; as.addRow([d.label, d.pct ? v * 100 : v, d.unit, inputStatus(k, v), inputStatus(k, v) === 'yours' ? 'Entered by you' : d.source]); }
  const buf = await wb.xlsx.writeBuffer();
  download(`${slug(p.name)}-report.xlsx`, new Blob([buf], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }));
}

/** Decorative shapes, text and logos as SVG, in stacking order. Logos keep their PNG (tint as an SVG filter). */
export function annotationsSVG(p: Project): string {
  const out: string[] = [];
  const col = (c?: string) => (!c || c === 'transparent' ? 'none' : c);
  for (const a of [...(p.annotations ?? [])].sort((x, y) => x.z - y.z)) {
    const tf = `transform="translate(${a.x} ${a.y}) rotate(${a.rotation})" opacity="${a.opacity}"`;
    const st = `fill="${col(a.fill)}" stroke="${col(a.stroke)}" stroke-width="${a.strokeWidth}"`;
    if (a.kind === 'rect') out.push(`<rect ${tf} x="${-a.width / 2}" y="${-a.height / 2}" width="${a.width}" height="${a.height}" rx="${a.cornerRadius ?? 0}" ${st}/>`);
    else if (a.kind === 'ellipse') out.push(`<ellipse ${tf} rx="${a.width / 2}" ry="${a.height / 2}" ${st}/>`);
    else if (a.kind === 'polygon') out.push(`<polygon ${tf} points="${(a.points ?? []).map((q) => `${q.x},${q.y}`).join(' ')}" ${st}/>`);
    else if (a.kind === 'line' || a.kind === 'arrow') {
      const pts = a.points ?? [];
      out.push(`<polyline ${tf} points="${pts.map((q) => `${q.x},${q.y}`).join(' ')}" fill="none" stroke="${a.stroke}" stroke-width="${a.strokeWidth}" stroke-linecap="round"/>`);
      if (a.kind === 'arrow' && pts.length > 1) {
        const e = pts[pts.length - 1], b = pts[pts.length - 2], w = Math.max(0.05, a.strokeWidth);
        const ang = (Math.atan2(e.y - b.y, e.x - b.x) * 180) / Math.PI;
        out.push(`<polygon opacity="${a.opacity}" points="0,0 ${-w * 5},${w * 2.5} ${-w * 5},${-w * 2.5}" fill="${a.stroke}" transform="translate(${a.x} ${a.y}) rotate(${a.rotation}) translate(${e.x} ${e.y}) rotate(${ang})"/>`);
      }
    } else if (a.kind === 'text') {
      const anchor = a.align === 'left' ? 'start' : a.align === 'right' ? 'end' : 'middle';
      const x = a.align === 'left' ? -a.width / 2 : a.align === 'right' ? a.width / 2 : 0;
      if (a.background) out.push(`<rect ${tf} x="${-a.width / 2}" y="${-a.height / 2}" width="${a.width}" height="${a.height}" fill="${a.background}"/>`);
      const lines = (a.text ?? '').split('\n');
      const fs = a.fontSize ?? 0.8;
      out.push(`<text ${tf} font-size="${fs}" font-weight="600" fill="${a.textColor ?? '#1d1d1f'}" text-anchor="${anchor}" dominant-baseline="middle">${lines.map((l, i) => `<tspan x="${x}" y="${(i - (lines.length - 1) / 2) * fs * 1.15}">${esc(l)}</tspan>`).join('')}</text>`);
    } else if (a.kind === 'logo') {
      const asset = p.assets?.find((x) => x.id === a.assetId);
      if (!asset) continue;
      const fid = `tint-${a.id}`;
      if (a.logoMode === 'tint' && a.tint) out.push(`<filter id="${fid}"><feFlood flood-color="${a.tint}"/><feComposite in2="SourceAlpha" operator="in"/></filter>`);
      out.push(`<image ${tf} x="${-a.width / 2}" y="${-a.height / 2}" width="${a.width}" height="${a.height}" href="${asset.dataUrl}" preserveAspectRatio="xMidYMid meet"${a.logoMode === 'tint' && a.tint ? ` filter="url(#${fid})"` : ''}/>`);
    }
  }
  return out.join('\n');
}
