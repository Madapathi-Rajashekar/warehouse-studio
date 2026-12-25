/**
 * Authoritative project model. Every view (2D plan, 3D scene, calculators,
 * exports) reads from this structure; nothing is derived from rendered pixels.
 *
 * Coordinate system: metres. Plan X runs east (left → right), plan Y runs south
 * (top → bottom), as on a drawing. In 3D, plan (x, y) maps to
 * world (x, 0, y) with Y up.
 */

export type Pt = { x: number; y: number };

/** Every physical dimension carries provenance so assumed values are never mistaken for measured ones. */
export type DimSource = 'unconfirmed' | 'user' | 'measured' | 'imported';

export interface Building {
  /** Outer footprint polygon, clockwise or anticlockwise. */
  outline: Pt[];
  clearHeight: number;
  wallThickness: number;
  wallColor: string;
  floorColor: string;
  roofColor: string;
  dimSource: DimSource;
}

export type ZoneKind =
  | 'inbound' | 'receiving' | 'qc' | 'storage' | 'picking' | 'vas' | 'packing' | 'dispatch' | 'outbound'
  | 'returns' | 'hazard' | 'charging' | 'office' | 'staff' | 'circulation' | 'road' | 'truckbay' | 'parking'
  | 'safety' | 'assembly' | 'waste' | 'reserved' | 'custom';

/** One run of selective pallet racking. Size and pallet positions are derived from these numbers. */
export interface RackSpec {
  bays: number;
  /** Including the floor level. */
  levels: number;
  palletsPerBay: number;
  /** 1 = single run, 2 = back to back. */
  sides: 1 | 2;
  /** Pallet plus goods (m). */
  loadHeight: number;
}

/** A saved alternative: its inputs and the drawing figures at the time it was saved. */
export interface Scenario {
  id: string;
  name: string;
  savedAt: string;
  inputs: import('../calc/inputs').PlanInputs;
  facts: import('../calc/engine').LayoutFacts;
}

export interface Zone {
  id: string;
  name: string;
  kind: ZoneKind;
  /** Polygon in plan metres. Rectangles are stored as 4-point polygons. */
  polygon: Pt[];
  color: string;
  /** User-entered required area (m²). Undefined = not set. */
  requiredArea?: number;
  locked: boolean;
  visible: boolean;
  notes: string;
  /** Free text: where the geometry came from. */
  source?: string;
}

export type ItemCategory = 'building' | 'operations' | 'logistics' | 'vehicles' | 'custom';

export interface Item {
  id: string;
  /** Catalogue key used to pick the 3D model and defaults. */
  type: string;
  name: string;
  category: ItemCategory;
  /** Centre of the footprint in plan metres. */
  x: number;
  y: number;
  /** Length along the item's local X axis (m). */
  length: number;
  /** Width along the item's local Y axis (m). */
  width: number;
  height: number;
  /** Degrees, clockwise in plan view. */
  rotation: number;
  /** Elevation of the item's base above floor (m), e.g. windows. */
  elevation: number;
  quantity: number;
  /** Unit cost in EUR. Undefined = not priced. */
  unitCost?: number;
  costSource?: 'estimate' | 'quote' | 'actual';
  /** Required clear space around the footprint (m). Undefined = not specified by user. */
  clearance?: number;
  /**
   * How the clearance may be used. 'exclusive' (default): nothing else may sit in it, including another
   * item's clearance. 'shared': it may overlap other shared clearances (a common aisle) but not footprints.
   */
  clearanceMode?: 'exclusive' | 'shared';
  /** Short visible label, e.g. a loading gate number (“Gate 3”). */
  label?: string;
  /** Loading gates: what the gate is used for, and the zone it serves. */
  gateUse?: 'inbound' | 'outbound' | 'both';
  gateZoneId?: string;
  /** Pallet positions provided by this item. Derived for racks, entered for floor storage. */
  storagePositions?: number;
  rack?: RackSpec;
  color: string;
  dimSource: DimSource;
  locked: boolean;
  /** Manual group (Ctrl+G) or a bulk arrangement (see Project.groups). */
  groupId?: string;
  notes: string;
}

/** Settings of a bulk arrangement: one unit repeated in rows and columns. */
export interface BulkLayout {
  quantity: number;
  /** Columns per row; 0 = choose automatically. */
  columns: number;
  /** Rotation of every unit inside the arrangement, relative to the group. */
  orientation: 0 | 90;
  /** Gap between units along a row (m). */
  spacingX: number;
  /** Gap between rows (m). */
  spacingY: number;
  /** Width of a cross aisle (m), replacing the row gap after every `aisleEvery` rows. */
  aisleWidth: number;
  /** 0 = no aisles. */
  aisleEvery: number;
  zoneId?: string;
  /** Only place units whose footprint lies fully inside the zone; the rest is reported as overflow. */
  fitWithinZone: boolean;
}

/** A bulk arrangement. Its member items are real objects (quantity 1 each) carrying groupId = id. */
export interface ItemGroup {
  id: string;
  name: string;
  /** Catalogue type of the repeated unit. */
  type: string;
  /** Top-left corner of the arrangement before rotation (plan metres). */
  x: number;
  y: number;
  /** Degrees, clockwise, around the top-left corner. */
  rotation: number;
  layout: BulkLayout;
  locked: boolean;
}

export type AnnotationKind = 'rect' | 'ellipse' | 'polygon' | 'line' | 'arrow' | 'text' | 'logo';

/**
 * Decorative shapes, text and logos. They never count as equipment, occupied floor, zones or capacity,
 * and are left out of collision checks.
 */
export interface Annotation {
  id: string;
  kind: AnnotationKind;
  /** Centre (rect, ellipse, text, logo) or origin of `points` (polygon, line, arrow). */
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  /** Polygon / line points relative to (x, y). */
  points?: Pt[];
  fill: string;
  stroke: string;
  /** Outline width in metres (drawn to scale). */
  strokeWidth: number;
  opacity: number;
  cornerRadius?: number;
  text?: string;
  /** Text height in metres. */
  fontSize?: number;
  textColor?: string;
  align?: 'left' | 'center' | 'right';
  /** Background behind text; '' = none. */
  background?: string;
  /** Logo: id of the PNG in Project.assets. */
  assetId?: string;
  logoMode?: 'original' | 'tint';
  tint?: string;
  /** Logo on the floor (default) or on the nearest outside wall in 3D. */
  placement?: 'floor' | 'wall';
  /** Height of the logo's bottom edge on a wall (m). */
  elevation?: number;
  locked: boolean;
  /** Stacking order; higher draws on top. */
  z: number;
}

export interface BudgetLine {
  id: string;
  label: string;
  /** One-off (fit-out, purchase) or recurring per year. */
  kind: 'one-off' | 'annual';
  /** EUR. Undefined = not entered yet. */
  amount?: number;
  source: 'estimate' | 'quote' | 'actual';
  notes?: string;
}

/** One-off and yearly amounts the user adds by hand. */
export interface Budget {
  lines: BudgetLine[];
}

/** User-supplied images (for example a logo PNG). Stored inside the project file. */
export interface Asset {
  id: string;
  name: string;
  dataUrl: string;
  width: number;
  height: number;
}

export interface Wall {
  id: string;
  a: Pt;
  b: Pt;
  thickness: number;
  height: number;
  color: string;
  locked: boolean;
}

export type NoteStatus = 'Planned' | 'Under Review' | 'Approved' | 'Completed';
export type NotePriority = 'Low' | 'Medium' | 'High' | 'Critical';

export interface Note {
  id: string;
  /** Attached object (zone, item or wall id), or undefined for a free pin. */
  targetId?: string;
  /** Pin location when not attached, or an offset anchor for attached notes. */
  at?: Pt;
  title: string;
  description: string;
  author: string;
  priority: NotePriority;
  status: NoteStatus;
  requirements: string;
  estimatedCost?: number;
  attachments: { name: string; dataUrl: string }[];
  createdAt: string;
}

export interface Route {
  id: string;
  fromZoneId: string;
  toZoneId: string;
  /** Optional intermediate waypoints. */
  via: Pt[];
  palletsPerDay?: number;
}

export interface PlanSettings {
  gridSize: number;
  snap: boolean;
  showGrid: boolean;
  showLabels: boolean;
  showDimensions: boolean;
  showZones: boolean;
  showItems: boolean;
  showWalls: boolean;
  showRoof: boolean;
  showClearances: boolean;
  /** Decorative yard, grass, trees and windows in 3D. Not measured. */
  showSite?: boolean;
  /** Animated staff, docking vehicles and parked cars in 3D (illustration only). */
  showLife?: boolean;
}

export interface Project {
  schema: 'warehouse-plan/1';
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  building: Building;
  zones: Zone[];
  items: Item[];
  walls: Wall[];
  notes: Note[];
  routes: Route[];
  /** Bulk arrangements (members are in `items`). Absent in files saved before bulk layout existed. */
  groups: ItemGroup[];
  annotations: Annotation[];
  assets: Asset[];
  budget: Budget;
  settings: PlanSettings;
  inputs: import('../calc/inputs').PlanInputs;
  scenarios: Scenario[];
}

export type EntityRef = { kind: 'zone' | 'item' | 'wall' | 'building' | 'note' | 'annotation'; id: string };
