import type { Item, Note, Project, Pt, Zone, ZoneKind } from './types';
import { catalogEntry, ZONE_TEMPLATES } from './catalog';
import { defaultInputs, normaliseInputs } from '../calc/inputs';
import { rectFromCorner } from '../geometry/polygon';

export const uid = (p = 'id') => `${p}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-3)}`;

export function newProject(opts: { name?: string; length?: number; width?: number; clearHeight?: number } = {}): Project {
  const now = new Date().toISOString();
  const L = opts.length ?? 100;
  const W = opts.width ?? 60;
  return {
    schema: 'warehouse-plan/1',
    id: uid('prj'),
    name: opts.name ?? 'New warehouse',
    createdAt: now,
    updatedAt: now,
    building: {
      outline: rectFromCorner(0, 0, L, W),
      clearHeight: opts.clearHeight ?? 10,
      wallThickness: 0.3,
      wallColor: '#f0f2f5',
      floorColor: '#c4c8cc',
      roofColor: '#c9ccd0',
      dimSource: 'unconfirmed',
    },
    zones: [],
    items: [],
    walls: [],
    notes: [],
    routes: [],
    groups: [],
    annotations: [],
    assets: [],
    budget: { lines: [] },
    settings: {
      gridSize: 0.5,
      snap: true,
      showGrid: true,
      showLabels: true,
      showDimensions: true,
      showZones: true,
      showItems: true,
      showWalls: true,
      showRoof: false,
      showClearances: true,
      showSite: true,
    },
    inputs: defaultInputs(),
    scenarios: [],
  };
}

export function newItem(type: string, at: Pt): Item {
  const c = catalogEntry(type);
  if (!c) throw new Error(`Unknown catalogue type ${type}`);
  return {
    id: uid('itm'),
    type,
    name: c.name,
    category: c.category,
    x: at.x,
    y: at.y,
    length: c.length,
    width: c.width,
    height: c.height,
    rotation: 0,
    elevation: c.elevation ?? 0,
    quantity: 1,
    color: c.color,
    dimSource: 'unconfirmed',
    locked: false,
    storagePositions: c.storagePositions,
    ...(c.rack ? { rack: { ...c.rack } } : {}),
    notes: '',
  };
}

export function newZone(kind: ZoneKind, polygon: Pt[], name?: string): Zone {
  const t = ZONE_TEMPLATES.find((z) => z.kind === kind) ?? ZONE_TEMPLATES[ZONE_TEMPLATES.length - 1];
  return { id: uid('zn'), name: name ?? t.name, kind, polygon, color: t.color, locked: false, visible: true, notes: '' };
}

export function newNote(partial: Partial<Note>): Note {
  return {
    id: uid('note'),
    title: 'New note',
    description: '',
    author: '',
    priority: 'Medium',
    status: 'Planned',
    requirements: '',
    attachments: [],
    createdAt: new Date().toISOString(),
    ...partial,
  };
}

/** Bring older or hand-edited project files up to the current schema without discarding data. */
export function normaliseProject(raw: any): Project {
  if (!raw || raw.schema !== 'warehouse-plan/1') throw new Error('This is not a warehouse plan file.');
  const base = newProject();
  return {
    ...base,
    ...raw,
    building: { ...base.building, ...raw.building },
    settings: { ...base.settings, ...raw.settings },
    inputs: normaliseInputs(raw.inputs),
    scenarios: (raw.scenarios ?? []).map((x: any) => ({ ...x, inputs: normaliseInputs(x.inputs) })),
    zones: raw.zones ?? [],
    items: raw.items ?? [],
    walls: raw.walls ?? [],
    notes: raw.notes ?? [],
    routes: raw.routes ?? [],
    groups: raw.groups ?? [],
    annotations: raw.annotations ?? [],
    assets: raw.assets ?? [],
    budget: { lines: raw.budget?.lines ?? [] },
  };
}

