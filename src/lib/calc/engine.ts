import type { Project } from '../model/types';
import type { SpaceReport } from './space';
import type { PlanInputs } from './inputs';
import type { StationKey } from '../model/catalog';
import { catalogEntry, GATE_TYPES, OPERATION_KINDS, STORAGE_KINDS } from '../model/catalog';
import { difference, geomArea, intersect, rectPolygon, toGeom, union, type Geom } from '../geometry/polygon';
import { itemFootprint, wallPolygon } from './space';
import { maxLevels, rackAisles } from './rack';

/**
 * The planning engine. `layoutFacts` measures the drawing once; `computePlan` turns those facts and the
 * inputs into capacity, staffing, docks and money. Both are pure, so scenarios can be compared without
 * reopening their drawings. Formulas and sources: docs/05-calculation-methodology.md.
 */

export interface LayoutFacts {
  buildingArea: number;
  /** Building less interior walls, columns, stairs and blocked zones. */
  usableArea: number;
  storageArea: number;
  operationArea: number;
  /** Rack aisles, routes and circulation zones, counted once. */
  aisleArea: number;
  positions: number;
  clearHeight: number;
  doorsIn: number;
  doorsOut: number;
  doorsBoth: number;
  stations: Record<StationKey, number>;
  liftTrucks: number;
  /** Narrowest aisle between facing racks (m); undefined with fewer than two racks. */
  narrowestAisle?: number;
  /** Pallet positions in racks without an entered price. */
  unpricedPositions: number;
  /** Prices entered on objects, plus one-off lines. */
  enteredOneOff: number;
  enteredAnnual: number;
}

export function layoutFacts(p: Project, space: SpaceReport): LayoutFacts {
  const bGeom = toGeom(p.building.outline);
  const zonesOf = (kinds: string[]) => union(p.zones.filter((z) => kinds.includes(z.kind)).map((z) => intersect(toGeom(z.polygon), bGeom)));
  const blocked: Geom[] = [
    zonesOf(['reserved']),
    ...p.walls.filter((w) => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y) > 1e-6).map((w) => toGeom(wallPolygon(w))),
    ...p.items.filter((i) => ['column', 'stairs', 'wall-int'].includes(i.type)).map((i) => toGeom(itemFootprint(i))),
  ];
  const usable = difference(bGeom, union(blocked));
  const aisles = rackAisles(p);
  const aisleGeoms = [
    zonesOf(['circulation', 'road']),
    ...p.items.filter((i) => catalogEntry(i.type)?.route).map((i) => toGeom(itemFootprint(i))),
    ...aisles.map((a) => toGeom(rectPolygon(a.mid.x, a.mid.y, a.length, a.width, a.rotation))),
  ];
  const stations: LayoutFacts['stations'] = { receiving: 0, qc: 0, packing: 0, returns: 0, vas: 0 };
  let doorsIn = 0, doorsOut = 0, doorsBoth = 0, liftTrucks = 0, unpricedPositions = 0, enteredOneOff = 0;
  for (const it of p.items) {
    const n = Math.max(1, it.quantity);
    const st = catalogEntry(it.type)?.station;
    if (st) stations[st] += n;
    if (GATE_TYPES.includes(it.type)) { if (it.gateUse === 'inbound') doorsIn += n; else if (it.gateUse === 'outbound') doorsOut += n; else doorsBoth += n; }
    if (it.type === 'forklift' || it.type === 'reach-truck') liftTrucks += n;
    if (it.unitCost !== undefined) enteredOneOff += it.unitCost * n;
    else if (it.rack) unpricedPositions += (it.storagePositions ?? 0) * n;
  }
  const lines = p.budget?.lines ?? [];
  const sum = (k: string) => lines.filter((l) => l.kind === k).reduce((s, l) => s + (l.amount ?? 0), 0);
  return {
    buildingArea: space.buildingArea,
    usableArea: geomArea(usable),
    storageArea: geomArea(zonesOf(STORAGE_KINDS)),
    operationArea: geomArea(zonesOf(OPERATION_KINDS)),
    aisleArea: geomArea(intersect(union(aisleGeoms), usable)),
    positions: space.storagePositions,
    clearHeight: p.building.clearHeight,
    doorsIn, doorsOut, doorsBoth, stations, liftTrucks,
    narrowestAisle: aisles.length ? Math.min(...aisles.map((a) => a.width)) : undefined,
    unpricedPositions,
    enteredOneOff: enteredOneOff + sum('one-off'),
    enteredAnnual: sum('annual'),
  };
}

export type ProcessKey = 'receive' | 'qc' | 'putaway' | 'replenish' | 'pick' | 'pack' | 'load' | 'returns';

export interface ProcessPlan {
  key: ProcessKey;
  name: string;
  unit: string;
  /** Volume on a planned average day and on a peak day. */
  volume: number;
  peakVolume: number;
  minutes: number;
  /** Staff on the payroll for an average day, holiday and sickness covered. */
  fte: number;
  /** People working at the same time on a peak day. */
  peakPeople: number;
  station?: StationKey;
  stationsNeeded: number;
  stationsDrawn: number;
}

/** What limits the building: how much of a peak day each resource can carry (1 = exactly enough). */
export interface Limit { key: string; name: string; have: number; need: number; unit: string; ratio: number }

export interface PlanResult {
  /** Planned average day (today × (1 + growth)) and peak day (× peak factor). */
  day: { orders: number; palletsIn: number; palletsOut: number };
  peak: { orders: number; palletsIn: number; palletsOut: number };
  storage: {
    stock: number; peakStock: number; needed: number; positions: number; gap: number;
    /** Average and peak stock ÷ positions. */
    use: number; peakUse: number; maxLevels: number; aisleShare: number; storageShare: number; operationShare: number;
  };
  processes: ProcessPlan[];
  directFte: number;
  indirectFte: number;
  totalFte: number;
  docks: { hoursIn: number; hoursOut: number; needIn: number; needOut: number; have: number; need: number };
  limits: Limit[];
  /** The tightest limit; undefined while something needed has not been drawn. */
  bottleneck?: Limit;
  /** Orders a day the drawn building can carry before the tightest limit is reached. */
  maxOrdersPerDay: number;
  finance: Finance;
}

export interface Finance {
  ordersPerYear: number;
  labourDirect: number; labourIndirect: number; rent: number; energy: number; trucks: number;
  writeOff: number; consumables: number; entered: number; other: number;
  total: number; fixed: number; variable: number;
  investment: number;
  perOrder: number; perPallet: number; perM2: number; variablePerOrder: number;
  income: number; result: number;
  /** Orders per working day where income covers cost; undefined when the price is below the variable cost. */
  breakEvenPerDay?: number;
  paybackYears?: number;
  missing: string[];
}

const div = (a: number, b: number) => (b > 0 ? a / b : 0);
/** Ceiling that forgives floating-point dust, so 3.0000000001 stays 3. */
const up = (v: number) => Math.ceil(v - 1e-9);

/** Stock that a steady flow builds up (Little's law). */
export const stockFromFlow = (perDay: number, days: number) => perDay * days;
export const positionsNeeded = (stock: number, peak: number, growth: number, occupancy: number) => up(div(stock * peak * (1 + growth), occupancy));
/** Doors needed to give `trucks` their door time inside the arrival window. */
export const doorsNeeded = (trucks: number, hoursPerTruck: number, window: number, use: number) => up(div(trucks * hoursPerTruck, window * use));
/** Staff on the payroll for a daily workload. */
export const fteFor = (volume: number, minutes: number, i: Pick<PlanInputs, 'hoursPerShift' | 'breakShare' | 'productivity' | 'absence'>) =>
  div((volume * minutes) / 60, i.hoursPerShift * (1 - i.breakShare) * i.productivity * (1 - i.absence));
export const breakEven = (fixed: number, price: number, variable: number) => (price > variable ? fixed / (price - variable) : undefined);

export function computePlan(i: PlanInputs, f: LayoutFacts): PlanResult {
  const g = 1 + i.growth;
  const day = { orders: i.ordersPerDay * g, palletsIn: i.palletsInPerDay * g, palletsOut: i.palletsOutPerDay * g };
  const peak = { orders: day.orders * i.peakFactor, palletsIn: day.palletsIn * i.peakFactor, palletsOut: day.palletsOut * i.peakFactor };

  // Storage
  const stock = stockFromFlow(day.palletsIn, i.dwellDays);
  const needed = positionsNeeded(stockFromFlow(i.palletsInPerDay, i.dwellDays), i.peakFactor, i.growth, i.targetOccupancy);
  const storage = {
    stock, peakStock: stock * i.peakFactor, needed, positions: f.positions, gap: f.positions - needed,
    use: div(stock, f.positions), peakUse: div(stock * i.peakFactor, f.positions),
    maxLevels: maxLevels(f.clearHeight, i.loadHeight, i.sprinklerGap),
    aisleShare: div(f.aisleArea, f.usableArea), storageShare: div(f.storageArea, f.usableArea), operationShare: div(f.operationArea, f.usableArea),
  };

  // Work
  const work = (d: typeof day): [ProcessKey, string, string, number, number, StationKey?][] => [
    ['receive', 'Unload and check', 'pallets', d.palletsIn, i.minReceive, 'receiving'],
    ['qc', 'Quality check', 'pallets', d.palletsIn * i.qcShare, i.minQc, 'qc'],
    ['putaway', 'Put away', 'pallets', d.palletsIn, i.minPutaway],
    ['replenish', 'Replenish picking', 'pallets', d.palletsOut * (1 - i.fullPalletShare), i.minReplenish],
    ['pick', 'Pick', 'lines', d.orders * i.linesPerOrder, i.minPickLine],
    ['pack', 'Pack', 'orders', d.orders, i.minPack, 'packing'],
    ['load', 'Retrieve and load', 'pallets', d.palletsOut, i.minLoad],
    ['returns', 'Handle returns', 'returns', d.orders * i.returnRate, i.minReturn, 'returns'],
  ];
  const onFloor = i.shifts * i.hoursPerShift * (1 - i.breakShare) * i.productivity;
  const pk = work(peak);
  const processes: ProcessPlan[] = work(day).map(([key, name, unit, volume, minutes, station], k) => {
    const people = div((pk[k][3] * minutes) / 60, onFloor);
    return {
      key, name, unit, volume, minutes, station, peakVolume: pk[k][3], fte: fteFor(volume, minutes, i), peakPeople: people,
      stationsNeeded: station ? up(people) : 0, stationsDrawn: station ? f.stations[station] : 0,
    };
  });
  const directFte = processes.reduce((s, x) => s + x.fte, 0);
  const indirectFte = directFte * i.indirectShare;

  // Docks, sized on the peak day. Doors without a use count for either direction.
  const trucksIn = peak.palletsIn / i.palletsPerTruck, trucksOut = peak.palletsOut / i.palletsPerTruck;
  const needIn = doorsNeeded(trucksIn, i.dockHours, i.dockWindow, i.doorUse), needOut = doorsNeeded(trucksOut, i.dockHours, i.dockWindow, i.doorUse);
  const have = f.doorsIn + f.doorsOut + f.doorsBoth;
  const docks = { hoursIn: trucksIn * i.dockHours, hoursOut: trucksOut * i.dockHours, needIn, needOut, have, need: needIn + needOut };

  // Limits: capacity ÷ peak need, before rounding up to whole doors and stations.
  const limits: Limit[] = [];
  const add = (key: string, name: string, unit: string, h: number, n: number) => n > 0 && limits.push({ key, name, unit, have: h, need: n, ratio: h / n });
  add('storage', 'Pallet positions', 'positions', f.positions, div(stock * i.peakFactor, i.targetOccupancy));
  // Unassigned doors help whichever direction is shorter, so test the pooled need and each direction with them.
  const doorHours = i.dockWindow * i.doorUse;
  const nIn = div(docks.hoursIn, doorHours), nOut = div(docks.hoursOut, doorHours);
  const doorLimits: Limit[] = ([
    ['dock-in', 'Inbound dock doors', f.doorsIn + f.doorsBoth, nIn],
    ['dock-out', 'Outbound dock doors', f.doorsOut + f.doorsBoth, nOut],
    ['dock', 'Dock doors', have, nIn + nOut],
  ] as const).filter((x) => x[3] > 0).map(([key, name, h, n]) => ({ key, name, unit: 'doors', have: h, need: n, ratio: h / n }));
  if (doorLimits.length) limits.push(doorLimits.reduce((a, b) => (b.ratio < a.ratio ? b : a)));
  const label: Record<StationKey, string> = { receiving: 'Receiving stations', qc: 'Quality check stations', packing: 'Packing stations', returns: 'Returns stations', vas: 'Assembly benches' };
  for (const x of processes) if (x.station) add(x.station, label[x.station], 'stations', x.stationsDrawn, x.peakPeople);
  limits.sort((a, b) => a.ratio - b.ratio);
  const bottleneck = limits[0];

  return {
    day, peak, storage, processes, directFte, indirectFte, totalFte: directFte + indirectFte, docks, limits, bottleneck,
    maxOrdersPerDay: bottleneck ? bottleneck.ratio * peak.orders : 0,
    finance: finance(i, f, day, directFte, indirectFte),
  };
}

function finance(i: PlanInputs, f: LayoutFacts, day: PlanResult['day'], direct: number, indirect: number): Finance {
  const paid = i.hoursPerShift * i.workDays * i.wage;
  const ordersPerYear = day.orders * i.workDays;
  const labourDirect = direct * paid, labourIndirect = indirect * paid;
  const rent = i.rent * f.buildingArea;
  const energy = i.energyUse * i.energyPrice * f.buildingArea;
  const trucks = f.liftTrucks * i.truckCost;
  const investment = f.unpricedPositions * i.rackCost + i.fitOut + f.enteredOneOff;
  const writeOff = investment / i.assetYears;
  const consumables = i.consumables * ordersPerYear;
  const subtotal = labourDirect + labourIndirect + rent + energy + trucks + writeOff + f.enteredAnnual;
  const other = subtotal * i.otherShare;
  const variable = labourDirect + consumables;
  const fixed = labourIndirect + rent + energy + trucks + writeOff + f.enteredAnnual + other;
  const total = variable + fixed;
  const variablePerOrder = div(variable, ordersPerYear);
  const income = i.price * ordersPerYear;
  const be = breakEven(fixed, i.price, variablePerOrder);
  const cash = income - total + writeOff;
  return {
    ordersPerYear, labourDirect, labourIndirect, rent, energy, trucks, writeOff, consumables, entered: f.enteredAnnual, other,
    total, fixed, variable, investment,
    perOrder: div(total, ordersPerYear), perPallet: div(total, (day.palletsIn + day.palletsOut) * i.workDays), perM2: div(total, f.buildingArea), variablePerOrder,
    income, result: income - total,
    breakEvenPerDay: be === undefined || !ordersPerYear ? undefined : be / i.workDays,
    paybackYears: cash > 0 ? investment / cash : undefined,
    missing: [
      ...(i.rent ? [] : ['Rent is not set, so cost and break-even are too low.']),
      ...(f.liftTrucks ? [] : ['No lift trucks are drawn, so their lease cost is zero.']),
    ],
  };
}

/** Effect on cost per order of moving one input 10% down and up, largest first. */
export function sensitivity(i: PlanInputs, f: LayoutFacts, keys: (keyof PlanInputs)[], step = 0.1) {
  const base = computePlan(i, f).finance.perOrder;
  return keys
    .map((key) => ({ key, down: computePlan({ ...i, [key]: i[key] * (1 - step) }, f).finance.perOrder - base, up: computePlan({ ...i, [key]: i[key] * (1 + step) }, f).finance.perOrder - base }))
    .sort((a, b) => Math.max(Math.abs(b.up), Math.abs(b.down)) - Math.max(Math.abs(a.up), Math.abs(a.down)));
}
