import { PDFDocument, StandardFonts, rgb, type PDFFont, type PDFPage } from 'pdf-lib';
import type { Project } from '../model/types';
import { computeSpace, itemFootprint } from '../calc/space';
import { computePlan, layoutFacts } from '../calc/engine';
import { planChecks } from '../calc/checks';
import { INPUT_KEYS, inputDef, inputStatus } from '../calc/inputs';
import { bounds, centroid, polygonArea } from '../geometry/polygon';
import { catalogEntry } from '../model/catalog';
import { DISCLAIMER, PRODUCT } from '@/config';

/** Layout and financial report, built in the browser from the same calculation the screens use. */
type RGB = ReturnType<typeof rgb>;
const hex = (h: string): RGB => { const n = parseInt(/^#?([0-9a-f]{6})/i.exec(h)?.[1] ?? 'd9d9d9', 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
const INK = hex('#1b1f27'), GREY = hex('#545c69'), LINE = hex('#dfe3ea'), BLUE = hex('#1553b6'), ORANGE = hex('#e8590c'), PALE = hex('#f3f5f9'), RED = hex('#b3261e');
const W = 595.28, H = 841.89, M = 46;
const n = (v: number, dp = 0) => (Number.isFinite(v) ? v.toLocaleString('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp }) : 'not known');
const eur = (v: number, dp = 0) => `${v < 0 ? '-' : ''}€${n(Math.abs(v), dp)}`;

export async function buildReport(p: Project, picture?: string): Promise<Uint8Array> {
  const space = computeSpace(p), facts = layoutFacts(p, space), plan = computePlan(p.inputs, facts), checks = planChecks(p, space, facts, plan), F = plan.finance, S = plan.storage;
  const pdf = await PDFDocument.create();
  pdf.setTitle(`${p.name}: warehouse report`);
  pdf.setCreator(PRODUCT.name);
  const font: PDFFont = await pdf.embedFont(StandardFonts.Helvetica), bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const chars = new Set(font.getCharacterSet());
  // The built-in PDF fonts cover Western European text only.
  const safe = (s: string) => [...s.replace(/−/g, '-')].map((c) => (chars.has(c.codePointAt(0)!) ? c : '?')).join('');
  let page!: PDFPage, y = 0;
  const text = (s: string, x: number, at: number, size = 10, o: { b?: boolean; c?: RGB; right?: boolean; mid?: boolean } = {}) => {
    const f = o.b ? bold : font, t = safe(s), w = f.widthOfTextAtSize(t, size);
    page.drawText(t, { x: o.right ? x - w : o.mid ? x - w / 2 : x, y: at, size, font: f, color: o.c ?? INK });
  };
  const wrap = (s: string, width: number, size: number, f = font) => {
    const out: string[] = [];
    let line = '';
    for (const word of safe(s).split(' ')) { const t = line ? `${line} ${word}` : word; if (f.widthOfTextAtSize(t, size) > width && line) { out.push(line); line = word; } else line = t; }
    return line ? [...out, line] : out;
  };
  const newPage = () => { page = pdf.addPage([W, H]); y = H - M; };
  const need = (h: number) => { if (y - h < M + 24) newPage(); };
  const para = (s: string, size = 10, c = GREY, width = W - 2 * M) => { for (const l of wrap(s, width, size)) { need(size * 1.5); y -= size * 1.4; text(l, M, y, size, { c }); } };
  const h1 = (s: string) => { need(40); y -= 20; text(s, M, y, 18, { b: true }); y -= 6; };
  const h2 = (s: string) => { need(60); y -= 28; text(s, M, y, 12.5, { b: true }); y -= 6; };
  const table = (cols: { t: string; w: number; r?: boolean }[], rows: string[][], boldLast = false) => {
    const total = cols.reduce((a, c) => a + c.w, 0), k = (W - 2 * M) / total;
    const xs = cols.map((_, i) => M + cols.slice(0, i).reduce((a, c) => a + c.w, 0) * k);
    const head = () => { y -= 14; cols.forEach((c, i) => text(c.t, c.r ? xs[i] + c.w * k - 2 : xs[i], y, 8.5, { c: GREY, right: c.r })); y -= 5; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: GREY }); };
    need(44); head();
    rows.forEach((r, ri) => {
      const cells = r.map((c, i) => wrap(c, cols[i].w * k - 6, 9)), h = Math.max(...cells.map((c) => c.length), 1) * 11.5 + 5;
      if (y - h < M + 24) { newPage(); head(); }
      cells.forEach((ls, i) => ls.forEach((l, li) => text(l, cols[i].r ? xs[i] + cols[i].w * k - 2 : xs[i], y - 12 - li * 11.5, 9, { right: cols[i].r, b: boldLast && ri === rows.length - 1 })));
      y -= h; page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.4, color: LINE });
    });
  };
  const bars = (rows: { l: string; v: number; t: string; c?: RGB }[], mark?: number) => {
    const x = M + 150, w = W - M - x - 74, top = Math.max(mark ?? 0, ...rows.map((r) => r.v), 1e-9);
    for (const r of rows) {
      need(20); y -= 18;
      text(r.l, M, y + 2, 9.5);
      page.drawRectangle({ x, y: y - 1, width: w, height: 11, color: PALE });
      page.drawRectangle({ x, y: y - 1, width: Math.max(1, (r.v / top) * w), height: 11, color: r.c ?? BLUE });
      if (mark !== undefined) page.drawRectangle({ x: x + (mark / top) * w - 0.7, y: y - 3, width: 1.4, height: 15, color: INK });
      text(r.t, W - M, y + 2, 9.5, { b: true, right: true });
    }
  };

  // 1. Summary
  newPage();
  y -= 26; text(p.name, M, y, 26, { b: true });
  y -= 18; text(`Warehouse layout and financial report, ${new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}`, M, y, 10.5, { c: GREY });
  if (picture) {
    const img = picture.startsWith('data:image/png') ? await pdf.embedPng(picture) : await pdf.embedJpg(picture);
    const k = Math.min((W - 2 * M) / img.width, 290 / img.height);
    y -= 16 + img.height * k; page.drawImage(img, { x: M + (W - 2 * M - img.width * k) / 2, y, width: img.width * k, height: img.height * k });
  }
  y -= 40;
  const figs = [[n(S.positions), 'pallet positions'], [`${n(S.peakUse * 100)}%`, 'full on a peak day'], [n(plan.totalFte), 'staff needed'], [eur(F.perOrder, 2), 'cost per order']];
  figs.forEach(([v, l], i) => { const x = M + (i * (W - 2 * M)) / 4; text(v, x, y, 21, { b: true }); text(l, x, y - 14, 9.5, { c: GREY }); });
  y -= 26;
  h2('In short');
  para(S.gap >= 0 ? `The racks hold ${n(S.positions)} pallets and a peak day needs ${n(S.needed)} positions, so ${n(S.gap)} are spare.` : `The racks hold ${n(S.positions)} pallets. A peak day needs ${n(S.needed)} positions, so ${n(-S.gap)} are missing.`, 10.5, INK);
  if (plan.bottleneck) para(`${plan.bottleneck.name} run out first, at about ${n(plan.maxOrdersPerDay)} orders a day. The plan has ${n(plan.day.orders)} on an average day and ${n(plan.peak.orders)} on a peak day.`, 10.5, INK);
  para(`Running the warehouse costs about ${eur(F.total)} a year. ${F.breakEvenPerDay === undefined ? 'Income per order does not cover the cost of handling it.' : `Income covers cost from ${n(F.breakEvenPerDay)} orders a day.`}`, 10.5, INK);
  const open = checks.filter((c) => c.level !== 'info');
  h2('Checks');
  if (!open.length) para('No overlaps, narrow aisles or missing capacity found.', 10, INK);
  for (const c of open.slice(0, 12)) para(c.text, 10, c.level === 'error' ? RED : INK);
  y -= 8; para(DISCLAIMER, 9.5);

  // 2. Floor plan
  newPage(); h1('Floor plan');
  const b = bounds(p.building.outline), k = Math.min((W - 2 * M - 16) / b.width, 520 / b.height);
  const X = (x: number) => M + 16 + (x - b.minX) * k, top = y - 26, Y = (v: number) => top - (v - b.minY) * k;
  const poly = (pts: { x: number; y: number }[], fill?: RGB, stroke?: RGB, opacity = 1, sw = 0.5) => {
    const d = `${pts.map((q, i) => `${i ? 'L' : 'M'}${((q.x - b.minX) * k).toFixed(2)},${((q.y - b.minY) * k).toFixed(2)}`).join(' ')} Z`;
    page.drawSvgPath(d, { x: X(b.minX), y: top, color: fill, borderColor: stroke, borderWidth: stroke ? sw : 0, opacity, borderOpacity: 1 });
  };
  poly(p.building.outline, PALE, INK, 1, 1.4);
  const inside = (it: { x: number; y: number }) => it.x > b.minX - 1 && it.x < b.maxX + 1 && it.y > b.minY - 1 && it.y < b.maxY + 1;
  for (const z of p.zones.filter((z) => z.visible)) poly(z.polygon, hex(z.color), GREY, 0.65, 0.4);
  for (const it of p.items) if (inside(it) && !catalogEntry(it.type)?.mobile) poly(itemFootprint(it), it.rack ? BLUE : catalogEntry(it.type)?.onWall ? ORANGE : hex(it.color), undefined, it.rack ? 0.75 : 0.9);
  for (const w of p.walls) page.drawLine({ start: { x: X(w.a.x), y: Y(w.a.y) }, end: { x: X(w.b.x), y: Y(w.b.y) }, thickness: Math.max(0.8, w.thickness * k), color: GREY });
  for (const z of p.zones.filter((z) => z.visible)) {
    const c = centroid(z.polygon), zb = bounds(z.polygon), w = bold.widthOfTextAtSize(safe(z.name), 7.5) + 8;
    if (zb.width * k < w * 0.7 || zb.height * k < 9) continue;
    page.drawRectangle({ x: X(c.x) - w / 2, y: Y(c.y) - 4, width: w, height: 12, color: rgb(1, 1, 1), opacity: 0.88 });
    text(z.name, X(c.x), Y(c.y), 7.5, { b: true, mid: true });
  }
  text(`${n(b.width, 1)} m`, X((b.minX + b.maxX) / 2), top + 8, 9, { mid: true, c: GREY });
  y = Y(b.maxY) - 24;
  page.drawRectangle({ x: M + 16, y, width: 10 * k, height: 3, color: INK }); text('10 m', M + 22 + 10 * k, y - 2, 9, { c: GREY });
  text(`${n(b.height, 1)} m deep, ${n(p.building.clearHeight, 1)} m clear height`, W - M, y - 2, 9, { right: true, c: GREY });
  h2('Zones');
  table([{ t: 'Zone', w: 5 }, { t: 'Area', w: 2, r: true }, { t: 'Share of building', w: 2.4, r: true }], p.zones.map((z) => [z.name, `${n(polygonArea(z.polygon))} m²`, `${n((space.zones.find((q) => q.id === z.id)?.pctOfBuilding ?? 0) * 100, 1)}%`]));

  // 3. Capacity and staff
  newPage(); h1('Capacity and staff');
  h2('Pallets in stock');
  bars([{ l: 'Average day', v: S.stock, t: n(S.stock) }, { l: 'Peak day', v: S.peakStock, t: n(S.peakStock) }, { l: 'Positions to plan for', v: S.needed, t: n(S.needed), c: ORANGE }], S.positions);
  y -= 6; para(`The black line marks the ${n(S.positions)} positions drawn.`, 9);
  h2('What limits the building on a peak day');
  table([{ t: 'Resource', w: 5 }, { t: 'Have', w: 2, r: true }, { t: 'Needed', w: 2, r: true }, { t: 'Have / needed', w: 2, r: true }], plan.limits.map((l) => [l.name, n(l.have), n(l.need, 1), n(l.ratio, 2)]));
  h2('Staff');
  table([{ t: 'Process', w: 4 }, { t: 'Per day', w: 3, r: true }, { t: 'Minutes each', w: 2, r: true }, { t: 'Staff (FTE)', w: 2, r: true }, { t: 'Stations drawn / needed', w: 3, r: true }],
    [...plan.processes.map((x) => [x.name, `${n(x.volume)} ${x.unit}`, n(x.minutes, 1), n(x.fte, 1), x.station ? `${x.stationsDrawn} / ${x.stationsNeeded}` : '']), ['Indirect staff', '', '', n(plan.indirectFte, 1), ''], ['Total', '', '', n(plan.totalFte, 1), '']], true);

  // 4. Finance
  newPage(); h1('Cost and income');
  h2('Cost per year');
  bars(([['Direct labour', F.labourDirect], ['Indirect labour', F.labourIndirect], ['Rent', F.rent], ['Electricity', F.energy], ['Lift trucks', F.trucks], ['Write-off', F.writeOff], ['Packaging', F.consumables], ['Own yearly costs', F.entered], ['Insurance, IT, other', F.other]] as const).filter((r) => r[1] > 0).sort((a, c) => c[1] - a[1]).map(([l, v]) => ({ l, v, t: eur(v) })));
  h2('Key figures');
  table([{ t: 'Figure', w: 5 }, { t: 'Value', w: 3, r: true }], [
    ['Total cost per year', eur(F.total)], ['Income per year', eur(F.income)], ['Result per year', eur(F.result)], ['Cost per order', eur(F.perOrder, 2)], ['Cost per pallet moved', eur(F.perPallet, 2)], ['Cost per m² of building', eur(F.perM2)],
    ['Investment', eur(F.investment)], ['Break-even', F.breakEvenPerDay === undefined ? 'none at this price' : `${n(F.breakEvenPerDay)} orders per day`], ['Payback', F.paybackYears ? `${n(F.paybackYears, 1)} years` : 'none at this price']]);
  for (const m of F.missing) para(m, 9.5);
  if (p.scenarios.length) {
    h2('Scenarios');
    const rows = [{ name: 'Current plan', r: plan }, ...p.scenarios.map((s) => ({ name: s.name, r: computePlan(s.inputs, s.facts) }))];
    table([{ t: 'Scenario', w: 4 }, { t: 'Orders per day', w: 2, r: true }, { t: 'Staff', w: 1.6, r: true }, { t: 'Cost per order', w: 2, r: true }, { t: 'Result per year', w: 2.4, r: true }], rows.map(({ name, r }) => [name, n(r.day.orders), n(r.totalFte, 1), eur(r.finance.perOrder, 2), eur(r.finance.result)]));
  }

  // 5. Assumptions
  newPage(); h1('Assumptions'); y -= 4;
  para('Every figure in this report depends on these inputs. Replace starting values with your own before you decide anything.');
  const st = { sourced: 'Public source', assumption: 'Assumption', yours: 'Yours' };
  table([{ t: 'Input', w: 4 }, { t: 'Value', w: 1.5, r: true }, { t: '', w: 0.2 }, { t: 'Unit', w: 2.4 }, { t: 'Status', w: 1.8 }, { t: 'Source', w: 5 }], INPUT_KEYS.map((key) => {
    const d = inputDef(key), v = p.inputs[key] * (d.pct ? 100 : 1), s = inputStatus(key, p.inputs[key]);
    return [d.label, n(v, Math.abs(v % 1) > 1e-6 ? 2 : 0), '', d.unit, st[s], s === 'yours' ? 'Entered by the planner.' : d.source];
  }));

  const pages = pdf.getPages();
  pages.forEach((q, i) => { page = q; text(DISCLAIMER, M, 26, 8, { c: GREY }); text(`${i + 1} of ${pages.length}`, W - M, 26, 8, { c: GREY, right: true }); });
  return pdf.save();
}
