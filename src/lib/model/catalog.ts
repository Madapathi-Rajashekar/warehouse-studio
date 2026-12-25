import type { ItemCategory, RackSpec, ZoneKind } from './types';
import type { RouteKind } from './routes';
import { rackPositions, rackSize } from '../calc/rack';

/**
 * Equipment catalogue. Sizes are typical starting values; every placed item stays marked
 * `dimSource: 'unconfirmed'` until the user confirms or edits it. No prices are filled in.
 */
export type ModelKey =
  | 'wall' | 'door' | 'window' | 'gate' | 'leveller' | 'column' | 'stairs' | 'mezzanine' | 'partition' | 'guard'
  | 'bench' | 'qc' | 'packing' | 'desk' | 'wrapper'
  | 'palletRack' | 'floorStack' | 'shelf' | 'mobileShelf' | 'cantilever'
  | 'forklift' | 'reachTruck' | 'palletTruck' | 'trolley' | 'rollCage' | 'conveyor' | 'charger' | 'bin' | 'box' | 'loadedPallet' | 'cabinet'
  | 'truck' | 'van' | 'semi' | 'car' | 'lockers' | 'extinguisher' | 'firstAid' | 'route';

export type Shelf = 'storage' | 'stations' | 'handling' | 'docks' | 'structure' | 'routes' | 'safety' | 'office';
export const SHELVES: { id: Shelf; label: string }[] = [
  { id: 'storage', label: 'Storage' },
  { id: 'stations', label: 'Workstations' },
  { id: 'handling', label: 'Handling' },
  { id: 'docks', label: 'Docks & yard' },
  { id: 'structure', label: 'Building' },
  { id: 'routes', label: 'Routes' },
  { id: 'safety', label: 'Safety' },
  { id: 'office', label: 'Office' },
];

/** Work done at a fixed station; the engine compares stations drawn with stations needed. */
export type StationKey = 'receiving' | 'qc' | 'packing' | 'returns' | 'vas';

export interface CatalogEntry {
  type: string;
  name: string;
  category: ItemCategory;
  group: string;
  length: number;
  width: number;
  height: number;
  elevation?: number;
  color: string;
  model: ModelKey;
  /** Sits in a wall opening; excluded from floor-occupancy totals. */
  onWall?: boolean;
  storagePositions?: number;
  rack?: RackSpec;
  station?: StationKey;
  basis?: string;
  shelf: Shelf;
  /** Vehicles: drawn and measured, but not counted as fixed floor footprint. */
  mobile?: boolean;
  /** Road / route floor marking: counted as circulation space, never as equipment. */
  route?: RouteKind;
  /** Extra words people search for. */
  words?: string;
}

const S = 'Typical starting size. Confirm before use.';
const R = '2.70 m beam for three Euro pallets, 0.10 m uprights, 1.10 m deep. Confirm with your rack supplier.';
type Rest = Partial<CatalogEntry>;
const e = (shelf: Shelf, type: string, name: string, model: ModelKey, [length, width, height]: [number, number, number], color: string, rest: Rest = {}): CatalogEntry => ({
  type, name, model, length, width, height, color, shelf, group: SHELVES.find((x) => x.id === shelf)!.label, basis: S,
  category: shelf === 'structure' || shelf === 'routes' ? 'building' : shelf === 'stations' || shelf === 'office' || shelf === 'safety' ? 'operations' : 'logistics',
  ...rest,
});
const rack = (type: string, name: string, spec: RackSpec, words: string): CatalogEntry => {
  const z = rackSize(spec);
  return e('storage', type, name, 'palletRack', [z.length, z.width, z.height], '#1b4f9c', { rack: spec, storagePositions: rackPositions(spec), basis: R, words });
};

export const CATALOG: CatalogEntry[] = [
  rack('pallet-rack', 'Pallet rack, single run', { bays: 4, levels: 4, palletsPerBay: 3, sides: 1, loadHeight: 1.5 }, 'racking shelving selective'),
  rack('pallet-rack-double', 'Pallet rack, back to back', { bays: 6, levels: 4, palletsPerBay: 3, sides: 2, loadHeight: 1.5 }, 'racking double selective'),
  e('storage', 'floor-stack', 'Floor stack, 2 high', 'floorStack', [3.75, 1.7, 2.6], '#c9a26b', { storagePositions: 12, words: 'block bulk pallets' }),
  e('storage', 'shelving-rack', 'Pick shelving', 'shelf', [2, 0.6, 2.4], '#8b97a5', { words: 'small parts picking' }),
  e('storage', 'mobile-shelf', 'Mobile shelving', 'mobileShelf', [2, 0.6, 2], '#8b97a5'),
  e('storage', 'bin-rack', 'Small-parts bins', 'mobileShelf', [1, 0.5, 2], '#3d7ac4', { words: 'tote box' }),
  e('storage', 'cantilever', 'Cantilever rack', 'cantilever', [4, 1.4, 4], '#1b4f9c', { words: 'long goods pipe timber' }),

  e('stations', 'receiving-desk', 'Receiving station', 'desk', [2.4, 1.2, 0.95], '#dfe5ec', { station: 'receiving', words: 'inbound goods in check' }),
  e('stations', 'qc-station', 'Quality check station', 'qc', [2.4, 1.2, 0.95], '#dfe5ec', { station: 'qc', words: 'inspection' }),
  e('stations', 'packing-bench', 'Packing station', 'packing', [2.4, 1, 0.95], '#dfe5ec', { station: 'packing', words: 'pack ship carton' }),
  e('stations', 'vas-bench', 'Assembly and labelling bench', 'bench', [2.4, 1, 0.95], '#dfe5ec', { station: 'vas', words: 'kitting value added' }),
  e('stations', 'returns-bench', 'Returns station', 'bench', [2.4, 1, 0.95], '#dfe5ec', { station: 'returns' }),
  e('stations', 'stretch-wrapper', 'Pallet wrapper', 'wrapper', [2.6, 1.6, 2.4], '#d8dee6', { words: 'stretch film' }),
  e('stations', 'conveyor', 'Roller conveyor', 'conveyor', [6, 0.8, 0.8], '#5d6b7a'),

  e('handling', 'forklift', 'Counterbalance forklift', 'forklift', [3.4, 1.2, 2.2], '#f2b705', { mobile: true, words: 'lift truck' }),
  e('handling', 'reach-truck', 'Reach truck', 'reachTruck', [2.4, 1.25, 2.4], '#f2b705', { mobile: true, words: 'lift truck' }),
  e('handling', 'pallet-truck', 'Pallet truck', 'palletTruck', [1.6, 0.6, 1.2], '#f2b705', { mobile: true }),
  e('handling', 'trolley', 'Picking trolley', 'trolley', [1, 0.6, 1], '#adb5bd'),
  e('handling', 'long-trolley', 'Long-goods trolley', 'trolley', [1.9, 0.7, 1.1], '#adb5bd'),
  e('handling', 'roll-cage', 'Roll cage', 'rollCage', [0.8, 0.7, 1.8], '#868e96'),
  e('handling', 'pallet', 'Empty Euro pallet', 'box', [1.2, 0.8, 0.144], '#c49a6c', { basis: 'Euro pallet, 1.20 × 0.80 × 0.144 m.' }),
  e('handling', 'loaded-pallet', 'Loaded pallet', 'loadedPallet', [1.2, 0.8, 1.5], '#c49a6c', { basis: 'Euro pallet with a 1.50 m load.' }),
  e('handling', 'charging-station', 'Truck charging point', 'charger', [1.2, 0.6, 1.5], '#2f8f5b', { words: 'battery' }),

  e('docks', 'gate-bridge', 'Dock door', 'gate', [3, 0.4, 3], '#5d6b7a', { category: 'building', onWall: true, words: 'loading gate bay' }),
  e('docks', 'gate-flat', 'Ground-level door', 'gate', [4, 0.4, 4.2], '#5d6b7a', { category: 'building', onWall: true, words: 'loading gate' }),
  e('docks', 'leveller', 'Dock leveller', 'leveller', [2.5, 2, 0.1], '#f2b705', { category: 'building' }),
  e('docks', 'truck', 'Rigid truck', 'truck', [10, 2.55, 3.8], '#f1f3f5', { category: 'vehicles', mobile: true }),
  e('docks', 'semi', 'Articulated lorry', 'semi', [16.5, 2.55, 4], '#f1f3f5', { category: 'vehicles', mobile: true }),
  e('docks', 'van', 'Delivery van', 'van', [6, 2.1, 2.7], '#ffffff', { category: 'vehicles', mobile: true }),
  e('docks', 'car', 'Car', 'car', [4.5, 1.8, 1.5], '#6f8fb3', { category: 'vehicles', mobile: true, words: 'parking' }),

  e('structure', 'wall-int', 'Interior wall segment', 'wall', [4, 0.15, 3], '#e9ebee'),
  e('structure', 'partition', 'Mesh partition', 'partition', [3, 0.08, 2.2], '#9aa4ad', { words: 'fence' }),
  e('structure', 'door', 'Personnel door', 'door', [1, 0.3, 2.1], '#5b6b7a', { onWall: true }),
  e('structure', 'window', 'Window', 'window', [2, 0.3, 1.2], '#9fd3f5', { onWall: true, elevation: 1.2 }),
  e('structure', 'column', 'Structural column', 'column', [0.4, 0.4, 8], '#c3c9d0', { words: 'pillar' }),
  e('structure', 'stairs', 'Stairs', 'stairs', [4, 1.2, 3], '#868e96'),
  e('structure', 'mezzanine', 'Mezzanine platform', 'mezzanine', [10, 6, 3], '#a5b4c4'),

  e('routes', 'road', 'Road, two-way', 'route', [10, 6, 0.02], '#6e7378', { route: 'road' }),
  e('routes', 'forklift-route', 'Forklift route', 'route', [10, 3.5, 0.02], '#c3c8cd', { route: 'forklift' }),
  e('routes', 'walkway', 'Pedestrian walkway', 'route', [10, 1.2, 0.02], '#4f9f68', { route: 'walkway' }),
  e('routes', 'zebra-crossing', 'Pedestrian crossing', 'route', [6, 3, 0.02], '#6e7378', { route: 'zebra' }),
  e('routes', 'road-corner', 'Road corner (90°)', 'route', [6, 6, 0.02], '#6e7378', { route: 'corner' }),
  e('routes', 'road-junction', 'Road junction', 'route', [6, 6, 0.02], '#6e7378', { route: 'junction' }),

  e('safety', 'emergency-exit', 'Emergency exit', 'door', [1.2, 0.3, 2.1], '#2f8f5b', { category: 'building', onWall: true, words: 'fire door' }),
  e('safety', 'rack-guard', 'Rack end guard', 'guard', [2.4, 0.15, 0.4], '#f2b705', { category: 'building', words: 'barrier protection' }),
  e('safety', 'safety-barrier', 'Safety barrier', 'guard', [2, 0.2, 1.1], '#f2b705', { category: 'building' }),
  e('safety', 'extinguisher', 'Fire extinguisher', 'extinguisher', [0.4, 0.3, 1.2], '#d6293e'),
  e('safety', 'first-aid', 'First aid and eyewash', 'firstAid', [0.6, 0.3, 1.6], '#2f8f5b'),
  e('safety', 'aed', 'Defibrillator (AED)', 'firstAid', [0.4, 0.2, 1.5], '#2f8f5b'),
  e('safety', 'spill-kit', 'Spill kit', 'bin', [0.8, 0.6, 1], '#f2b705'),
  e('safety', 'hazard-cabinet', 'Hazardous goods cabinet', 'cabinet', [1.2, 0.6, 2], '#f2b705', { words: 'chemical fire' }),

  e('office', 'office-desk', 'Office desk', 'desk', [1.6, 0.8, 0.75], '#e4e7eb'),
  e('office', 'lockers', 'Staff lockers', 'lockers', [1.2, 0.5, 1.9], '#8196b0'),
  e('office', 'waste', 'Waste container', 'bin', [2, 1.2, 1.4], '#2b7a4b', { words: 'recycling' }),
];

export const CATALOG_BY_TYPE = Object.fromEntries(CATALOG.map((c) => [c.type, c])) as Record<string, CatalogEntry>;
/** User-defined plain blocks (not shown in the library list). */
CATALOG_BY_TYPE['custom-box'] = { type: 'custom-box', name: 'Custom object', category: 'custom', group: 'Custom', length: 1, width: 1, height: 1, color: '#868e96', model: 'wall', shelf: 'structure' };

/** Zone types that may lie outside the building (yard, parking) without being an error. */
export const SITE_ZONE_KINDS: ZoneKind[] = ['road', 'parking', 'truckbay', 'assembly'];

/** Gates get a running number label when placed. */
export const GATE_TYPES = ['gate-bridge', 'gate-flat'];

export function catalogEntry(type: string): CatalogEntry | undefined {
  return CATALOG_BY_TYPE[type];
}

export interface ZoneTemplate {
  kind: ZoneKind;
  name: string;
  color: string;
  flowOrder?: number;
}

/** Goods flow first, then supporting areas. Sizes are drawn by the user. */
export const ZONE_TEMPLATES: ZoneTemplate[] = [
  { kind: 'inbound', name: 'Unloading', color: '#cfe0fb', flowOrder: 1 },
  { kind: 'receiving', name: 'Receiving and staging', color: '#dbe8fc', flowOrder: 2 },
  { kind: 'qc', name: 'Quality check', color: '#fdf0c8', flowOrder: 3 },
  { kind: 'storage', name: 'Pallet storage', color: '#e6eaf0', flowOrder: 4 },
  { kind: 'picking', name: 'Picking', color: '#d5efe9', flowOrder: 5 },
  { kind: 'vas', name: 'Assembly and labelling', color: '#e8def8', flowOrder: 6 },
  { kind: 'packing', name: 'Packing', color: '#dcf0da', flowOrder: 7 },
  { kind: 'dispatch', name: 'Dispatch staging', color: '#fde3d3', flowOrder: 8 },
  { kind: 'outbound', name: 'Loading', color: '#fbd3bb', flowOrder: 9 },
  { kind: 'returns', name: 'Returns', color: '#eadff5' },
  { kind: 'hazard', name: 'Hazardous goods', color: '#ffd9d6' },
  { kind: 'charging', name: 'Truck charging', color: '#d9f0e2' },
  { kind: 'office', name: 'Offices', color: '#eef0f3' },
  { kind: 'staff', name: 'Staff facilities', color: '#f0ebf5' },
  { kind: 'circulation', name: 'Aisle or walkway', color: '#f4f5f7' },
  { kind: 'road', name: 'Internal road', color: '#d0d4d9' },
  { kind: 'truckbay', name: 'Truck position', color: '#e3e6ea' },
  { kind: 'parking', name: 'Car parking', color: '#e9ecef' },
  { kind: 'safety', name: 'Keep clear', color: '#fff1b8' },
  { kind: 'assembly', name: 'Emergency assembly point', color: '#d3f0dc' },
  { kind: 'waste', name: 'Waste and recycling', color: '#d9ead9' },
  { kind: 'reserved', name: 'Blocked or not in scope', color: '#d5d9de' },
  { kind: 'custom', name: 'Custom zone', color: '#e9ecef' },
];

export const STORAGE_KINDS: ZoneKind[] = ['storage', 'hazard'];
export const OPERATION_KINDS: ZoneKind[] = ['inbound', 'receiving', 'qc', 'picking', 'vas', 'packing', 'dispatch', 'outbound', 'returns'];
