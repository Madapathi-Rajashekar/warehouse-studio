import type { Project } from '../model/types';
import type { SpaceReport } from './space';
import type { LayoutFacts, PlanResult } from './engine';
import { rackAisles } from './rack';

export type CheckScreen = 'design' | 'capacity' | 'workforce' | 'finance';
export interface Check { level: 'error' | 'warning' | 'info'; text: string; screen: CheckScreen; ids: string[] }

const n0 = (v: number) => Math.round(v).toLocaleString('en-GB');

/** Rack checks that depend on the inputs: truck aisle and height under sprinklers. */
export function rackChecks(p: Project): Check[] {
  const out: Check[] = [];
  const need = p.inputs.aisleWidth;
  for (const a of rackAisles(p)) {
    if (a.width < need - 1e-6) out.push({ level: 'error', screen: 'design', ids: [a.a, a.b], text: `The aisle between two racks is ${a.width.toFixed(2)} m wide. Your truck needs ${need.toFixed(2)} m.` });
  }
  const top = p.building.clearHeight - p.inputs.sprinklerGap;
  const tall = p.items.filter((i) => i.rack && i.elevation + i.height > top + 1e-6);
  if (tall.length) out.push({ level: 'error', screen: 'design', ids: tall.map((i) => i.id), text: `${tall.length} rack${tall.length > 1 ? 's reach' : ' reaches'} above ${top.toFixed(2)} m, the clear height less the sprinkler gap. Use fewer levels.` });
  return out;
}

/** Everything a planner should look at next, most serious first. */
export function planChecks(p: Project, space: SpaceReport, f: LayoutFacts, r: PlanResult): Check[] {
  const out = rackChecks(p);
  for (const w of space.warnings) if (w.kind === 'geometry') out.push({ level: w.level, text: w.message, ids: w.ids, screen: 'design' });
  if (!f.positions) out.push({ level: 'warning', screen: 'design', ids: [], text: 'No pallet positions yet. Add racks from the Storage library.' });
  else if (r.storage.gap < 0) out.push({ level: 'warning', screen: 'capacity', ids: [], text: `${n0(-r.storage.gap)} pallet positions short on a peak day.` });
  if (!r.docks.have) out.push({ level: 'warning', screen: 'design', ids: [], text: `No dock doors yet. A peak day needs ${r.docks.need}.` });
  else if (r.docks.have < r.docks.need) out.push({ level: 'warning', screen: 'capacity', ids: [], text: `${r.docks.need - r.docks.have} more dock door${r.docks.need - r.docks.have > 1 ? 's' : ''} needed on a peak day.` });
  for (const x of r.processes) {
    const gap = x.stationsNeeded - x.stationsDrawn;
    if (x.station && gap > 0) out.push({ level: 'warning', screen: 'workforce', ids: [], text: `${x.name}: ${x.stationsDrawn} of ${x.stationsNeeded} stations drawn.` });
  }
  for (const m of r.finance.missing) out.push({ level: 'info', screen: 'finance', ids: [], text: m });
  if (space.unconfirmedItems) out.push({ level: 'info', screen: 'design', ids: [], text: `${space.unconfirmedItems} objects still use typical sizes. Confirm them against real measurements.` });
  const rank = { error: 0, warning: 1, info: 2 };
  return out.sort((a, b) => rank[a.level] - rank[b.level]);
}
