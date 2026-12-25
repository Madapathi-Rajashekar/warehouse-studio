/**
 * Every planning input, with its unit, default and where the default comes from.
 *   sourced    – taken from public reference data (see docs/CALCULATION-METHODOLOGY.md)
 *   assumption – our starting value; replace it with your own figure
 * A value the user changes is shown as "yours".
 */
export type InputGroup = 'demand' | 'storage' | 'labour' | 'times' | 'docks' | 'finance';
export interface InputDef {
  label: string;
  unit: string;
  value: number;
  basis: 'sourced' | 'assumption';
  source: string;
  group: InputGroup;
  min?: number;
  max?: number;
  step?: number;
  /** Stored as a fraction, shown as a percentage. */
  pct?: boolean;
}

const a = (group: InputGroup, label: string, unit: string, value: number, source: string, rest: Partial<InputDef> = {}): InputDef => ({ group, label, unit, value, source, basis: 'assumption', min: 0, ...rest });
const P = { pct: true, step: 1, max: 1 };

export const INPUTS = {
  ordersPerDay: a('demand', 'Orders shipped', 'per day', 1200, 'Starting value. Use your order history.', { step: 50 }),
  linesPerOrder: a('demand', 'Lines per order', 'lines', 2.5, 'Starting value. Use your order history.', { step: 0.1 }),
  palletsInPerDay: a('demand', 'Pallets received', 'per day', 120, 'Starting value. Use your receiving log.', { step: 5 }),
  palletsOutPerDay: a('demand', 'Pallets shipped', 'per day', 110, 'Starting value. Use your dispatch log.', { step: 5 }),
  fullPalletShare: a('demand', 'Shipped as whole pallets', '%', 0.4, 'Starting value. The rest leaves through picking and packing.', P),
  returnRate: a('demand', 'Orders returned', '%', 0.03, 'Starting value. Varies widely by product.', P),
  peakFactor: a('demand', 'Peak day compared with average', '×', 1.25, 'Starting value. Busiest weeks ÷ average.', { step: 0.05, min: 1 }),
  growth: a('demand', 'Growth to plan for', '%', 0.1, 'Starting value.', { ...P, max: 5 }),
  workDays: a('demand', 'Working days', 'per year', 250, 'Five-day week less public holidays.', { max: 366, step: 1 }),

  dwellDays: a('storage', 'Time in stock', 'working days', 20, 'Starting value. Stock ÷ pallets received per day.', { step: 1 }),
  targetOccupancy: a('storage', 'Target occupancy', '%', 0.85, 'Common rule of thumb, not a law. Fuller racks slow put-away.', { ...P, min: 0.1 }),
  loadHeight: a('storage', 'Load height with pallet', 'm', 1.5, 'Starting value. Measure your tallest regular load.', { step: 0.05, min: 0.3 }),
  sprinklerGap: a('storage', 'Gap under sprinklers', 'm', 0.457, '18 in, OSHA 1910.159. Local fire rules may ask for more.', { basis: 'sourced', step: 0.05 }),
  aisleWidth: a('storage', 'Aisle needed by your truck', 'm', 2.8, 'Reach truck, 2.4 to 3.2 m by model. Check the truck data sheet.', { basis: 'sourced', step: 0.1, min: 0.6 }),

  shifts: a('labour', 'Shifts per day', 'shifts', 2, 'Starting value.', { step: 1, min: 1, max: 3 }),
  hoursPerShift: a('labour', 'Paid hours per shift', 'h', 8, 'Starting value.', { step: 0.5, min: 1, max: 12 }),
  breakShare: a('labour', 'Breaks and briefings', '%', 0.1, 'Starting value.', { ...P, max: 0.9 }),
  productivity: a('labour', 'Time on task', '%', 0.85, 'Starting value. Allows for waiting and small delays.', { ...P, min: 0.1 }),
  absence: a('labour', 'Holiday, sickness and training', '%', 0.14, 'Starting value. Use your payroll figure.', { ...P, max: 0.9 }),
  indirectShare: a('labour', 'Indirect staff on top of direct', '%', 0.15, 'Starting value. Supervision, cleaning, stock control.', { ...P, max: 2 }),

  minReceive: a('times', 'Unload and check one pallet', 'min', 3, 'Starting value. Time ten pallets to replace it.', { step: 0.1 }),
  minPutaway: a('times', 'Put away one pallet', 'min', 3, 'Starting value. Depends on travel distance.', { step: 0.1 }),
  minReplenish: a('times', 'Replenish one pallet to picking', 'min', 3.5, 'Starting value.', { step: 0.1 }),
  minPickLine: a('times', 'Pick one line', 'min', 1, 'Starting value, 60 lines per hour with walking.', { step: 0.1 }),
  minPack: a('times', 'Pack one order', 'min', 2, 'Starting value.', { step: 0.1 }),
  minLoad: a('times', 'Retrieve and load one pallet', 'min', 3.5, 'Starting value.', { step: 0.1 }),
  minReturn: a('times', 'Handle one return', 'min', 5, 'Starting value.', { step: 0.5 }),
  qcShare: a('times', 'Pallets quality checked', '%', 0.1, 'Starting value.', P),
  minQc: a('times', 'Quality check one pallet', 'min', 8, 'Starting value.', { step: 0.5 }),

  palletsPerTruck: a('docks', 'Pallets per truck', 'pallets', 33, 'Euro pallets on a full trailer. Lower it for part loads.', { step: 1, min: 1 }),
  dockHours: a('docks', 'Door time per truck', 'h', 1.5, 'Starting value, including docking and paperwork.', { step: 0.25, min: 0.1 }),
  dockWindow: a('docks', 'Hours trucks can arrive', 'h per day', 10, 'Starting value.', { step: 0.5, min: 0.5, max: 24 }),
  doorUse: a('docks', 'Target door use', '%', 0.7, 'Starting value. Leaves room for late trucks.', { ...P, min: 0.1 }),

  wage: a('finance', 'Labour cost', '€ per paid hour', 30.6, 'Eurostat 2025, transport and storage, EU average, with employer costs.', { basis: 'sourced', step: 0.5 }),
  rent: a('finance', 'Rent and service charge', '€ per m² per year', 0, 'Not set. Enter the figure from your lease or an agent.', { step: 1 }),
  energyUse: a('finance', 'Electricity use', 'kWh per m² per year', 36.6, 'US CBECS survey, median warehouse.', { basis: 'sourced', step: 1 }),
  energyPrice: a('finance', 'Electricity price', '€ per kWh', 0.2, 'Starting value. Use your contract price.', { step: 0.01 }),
  truckCost: a('finance', 'Lift truck lease and service', '€ per truck per year', 9000, 'Starting value. Ask for a quote.', { step: 500 }),
  rackCost: a('finance', 'Racking, installed', '€ per position', 60, 'Starting value. Ask for a quote.', { step: 5 }),
  fitOut: a('finance', 'Other fit-out', '€', 150000, 'Starting value. Docks, IT, benches, safety.', { step: 5000 }),
  assetYears: a('finance', 'Write-off period', 'years', 10, 'Starting value.', { step: 1, min: 1 }),
  consumables: a('finance', 'Packaging per order', '€', 0.6, 'Starting value.', { step: 0.05 }),
  otherShare: a('finance', 'Insurance, IT and other', '%', 0.08, 'Starting value, on top of all other yearly costs.', { ...P, max: 2 }),
  price: a('finance', 'Income per order', '€', 6.5, 'Starting value. What you charge, or your current cost to serve.', { step: 0.1 }),
} satisfies Record<string, InputDef>;

export type InputKey = keyof typeof INPUTS;
export type PlanInputs = Record<InputKey, number>;
export const INPUT_KEYS = Object.keys(INPUTS) as InputKey[];
export const defaultInputs = (): PlanInputs => Object.fromEntries(INPUT_KEYS.map((k) => [k, INPUTS[k].value])) as PlanInputs;
export const inputDef = (k: InputKey): InputDef => INPUTS[k];
export const inputStatus = (k: InputKey, v: number): 'sourced' | 'assumption' | 'yours' => (Math.abs(v - INPUTS[k].value) > 1e-9 ? 'yours' : INPUTS[k].basis);

/** Fill gaps and drop unknown or invalid values, so an old or edited file always loads. */
export function normaliseInputs(raw: unknown): PlanInputs {
  const out = defaultInputs();
  const r = (raw ?? {}) as Record<string, unknown>;
  for (const k of INPUT_KEYS) {
    const v = r[k], d = inputDef(k);
    if (typeof v === 'number' && Number.isFinite(v)) out[k] = Math.min(d.max ?? Infinity, Math.max(d.min ?? -Infinity, v));
  }
  return out;
}

/** Typical working aisle by truck type (m); verify against the selected truck and site. */
export const TRUCK_AISLES = [
  { id: 'counterbalance', label: 'Counterbalance', width: 3.8 },
  { id: 'reach', label: 'Reach truck', width: 2.8 },
  { id: 'vna', label: 'Very narrow aisle', width: 1.8 },
] as const;

/** Eurostat labour cost per hour, transport and storage (2025; Netherlands 2024). */
export const WAGES = [
  { id: 'EU', label: 'EU average', value: 30.6 }, { id: 'DE', label: 'Germany', value: 35.8 }, { id: 'FR', label: 'France', value: 38.3 },
  { id: 'NL', label: 'Netherlands (2024)', value: 41 }, { id: 'ES', label: 'Spain', value: 26.3 }, { id: 'PL', label: 'Poland', value: 17.9 },
] as const;
