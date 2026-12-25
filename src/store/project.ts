'use client';
import { GATE_TYPES, type Shelf } from '@/lib/model/catalog';
import { create } from 'zustand';
import type { Annotation, Asset, BulkLayout, EntityRef, Item, ItemGroup, Note, PlanSettings, Project, Pt, RackSpec, Wall, Zone } from '@/lib/model/types';
import { applyGroup, evaluateGroup, makeGroupFromItem, pruneGroups, reanchorGroups, rotateGroup } from '@/lib/model/groups';
import { newItem, newProject, normaliseProject, uid } from '@/lib/model/factory';
import { rectPolygon, centroid } from '@/lib/geometry/polygon';
import * as storage from '@/lib/io/storage';
import { placeAsset as placeAssetIn, type LibraryAsset } from '@/lib/model/library';
import { useLibrary } from './library';
import { applyRack } from '@/lib/calc/rack';
import type { InputKey } from '@/lib/calc/inputs';
import { clipSize, makeClip, pasteClip, type Clip } from '@/lib/model/clipboard';

/** The object clipboard lives outside the undo history and survives switching layouts (and reloads, when storage allows). */
const CLIP_KEY = 'wplan:clipboard';
let clip: Clip | null = null;
function readClip(): Clip | null {
  if (clip) return clip;
  try { clip = JSON.parse(localStorage.getItem(CLIP_KEY) ?? 'null'); } catch { clip = null; }
  return clip;
}

export type Tool = 'select' | 'pan' | 'rect-zone' | 'poly-zone' | 'wall' | 'measure' | 'outline' | 'note'
  | 'shape-rect' | 'shape-ellipse' | 'shape-polygon' | 'shape-line' | 'shape-arrow' | 'shape-text';
export type Screen = 'design' | 'capacity' | 'workforce' | 'simulate' | 'finance' | 'compare';
export type ViewMode = '2d' | 'iso' | 'persp' | 'top' | 'inside';

/** Footprints drawn on the plan while the bulk panel is being edited (not part of the project). */
export type BulkPreview = { rects: Pt[][]; ok: boolean[]; outline: Pt[] } | null;

const HISTORY_LIMIT = 150;

interface State {
  project: Project;
  past: Project[];
  future: Project[];
  selection: EntityRef[];
  tool: Tool;
  view: ViewMode;
  zoneKindForTool: Zone['kind'];
  dirty: boolean;
  lastSavedAt?: string;
  rightTab: 'properties' | 'space' | 'notes';
  leftTab: 'zones' | 'draw' | 'mine' | Shelf;
  /** Design = plan and 3D; the others show calculations from the same drawing. */
  screen: Screen;
  setScreen: (s: Screen) => void;
  leftOpen: boolean;
  rightOpen: boolean;
  /** Focus on layout: panels and the figures bar hidden. */
  focus: boolean;
  leftWidth: number;
  rightWidth: number;
  bulkPreview: BulkPreview;
  /** Item whose bulk-layout editor should open in the inspector. */
  bulkRequest: string | null;
  setBulkRequest: (id: string | null) => void;
  setPanels: (p: Partial<Pick<State, 'leftOpen' | 'rightOpen' | 'focus' | 'leftWidth' | 'rightWidth'>>) => void;
  /** Open the details panel on a tab (summary cards, etc.). */
  reveal: (tab: State['rightTab'], sel?: EntityRef[]) => void;
  setBulkPreview: (p: BulkPreview) => void;

  /** Apply a mutation as one undoable step. */
  commit: (label: string, fn: (p: Project) => void) => void;
  /** Mutate without a history entry (live drag). Call `commit` or `endLive` afterwards. */
  live: (fn: (p: Project) => void) => void;
  beginLive: () => void;
  endLive: () => void;
  undo: () => void;
  redo: () => void;

  select: (refs: EntityRef[], additive?: boolean) => void;
  setTool: (t: Tool) => void;
  setView: (v: ViewMode) => void;
  setZoneKindForTool: (k: Zone['kind']) => void;
  setRightTab: (t: State['rightTab']) => void;
  setLeftTab: (t: State['leftTab']) => void;
  setSetting: <K extends keyof PlanSettings>(k: K, v: PlanSettings[K]) => void;

  addItem: (type: string, at: Pt) => string;
  /** Place a saved library object or assembly centred on `at` (one undo step) and select it. */
  placeAsset: (a: LibraryAsset, at: Pt) => void;
  /** Turn an item into a bulk arrangement (one undo step). Returns the group id. */
  makeBulk: (itemId: string, layout: BulkLayout) => string | undefined;
  setInput: (k: InputKey, v: number) => void;
  /** Change rack bays, levels and so on; size and positions follow. Applies to all given racks (one undo step). */
  setRack: (ids: string[], patch: Partial<RackSpec>) => void;
  /** Change a bulk arrangement's position / layout and the shared unit fields (one undo step). */
  updateGroup: (groupId: string, patch: Partial<Omit<ItemGroup, 'layout' | 'id'>> & { layout?: Partial<BulkLayout> }, unit?: Partial<Item>) => void;
  addAnnotation: (a: Annotation) => void;
  updateAnnotation: (id: string, fn: (a: Annotation) => void, label?: string) => void;
  addAsset: (a: Asset) => void;
  reorderAnnotation: (id: string, dir: 'front' | 'back' | 'up' | 'down') => void;
  addZone: (z: Zone) => void;
  addWall: (w: Omit<Wall, 'id'>) => void;
  addNote: (n: Note) => void;
  deleteSelection: () => void;
  duplicateSelection: () => void;
  /** What the object clipboard holds (null = empty), for enabling Paste. */
  clipboard: { count: number } | null;
  /** Copy the selection (whole groups and arrangements) to the object clipboard. Returns how many objects were copied. */
  copySelection: () => number;
  /** Copy, then delete what is not locked (one undo step for the delete). */
  cutSelection: () => void;
  /** Paste with a fresh id for everything, offset so repeated pastes step down and right; `inPlace` keeps positions. */
  pasteClipboard: (inPlace?: boolean) => void;
  rotateSelection: (deg: number) => void;
  nudgeSelection: (dx: number, dy: number) => void;
  toggleLockSelection: () => void;
  groupSelection: () => void;
  ungroupSelection: () => void;
  alignSelection: (mode: 'left' | 'right' | 'top' | 'bottom' | 'hcenter' | 'vcenter') => void;

  loadProject: (p: Project) => void;
  saveNow: () => void;
}

let liveBase: Project | null = null;

export const useStore = create<State>((set, get) => ({
  project: newProject(),
  past: [],
  future: [],
  selection: [],
  tool: 'select',
  view: 'persp',
  zoneKindForTool: 'storage',
  dirty: false,
  rightTab: 'properties',
  leftTab: 'storage',
  screen: 'design',
  setScreen: (screen) => set({ screen }),
  leftOpen: true,
  rightOpen: false,
  focus: false,
  leftWidth: 296,
  rightWidth: 336,
  bulkPreview: null,
  bulkRequest: null,
  setBulkRequest: (bulkRequest) => set({ bulkRequest }),
  setPanels: (p) => set(p),
  reveal: (rightTab, sel) => set((s) => ({ rightTab, rightOpen: true, focus: false, selection: sel ?? s.selection })),
  setBulkPreview: (bulkPreview) => set({ bulkPreview }),

  commit: (_label, fn) => {
    const base = liveBase ?? get().project;
    const next = structuredClone(get().project);
    fn(next);
    next.updatedAt = new Date().toISOString();
    liveBase = null;
    set((s) => ({ project: next, past: [...s.past, base].slice(-HISTORY_LIMIT), future: [], dirty: true }));
  },
  beginLive: () => {
    if (!liveBase) liveBase = get().project;
  },
  live: (fn) => {
    if (!liveBase) liveBase = get().project;
    const next = structuredClone(get().project);
    fn(next);
    set({ project: next });
  },
  endLive: () => {
    if (!liveBase) return;
    const base = liveBase;
    liveBase = null;
    if (base === get().project) return;
    set((s) => ({ past: [...s.past, base].slice(-HISTORY_LIMIT), future: [], dirty: true }));
  },
  undo: () =>
    set((s) => {
      if (!s.past.length) return s;
      const prev = s.past[s.past.length - 1];
      return { project: prev, past: s.past.slice(0, -1), future: [s.project, ...s.future], dirty: true, selection: filterSel(s.selection, prev) };
    }),
  redo: () =>
    set((s) => {
      if (!s.future.length) return s;
      const nxt = s.future[0];
      return { project: nxt, past: [...s.past, s.project], future: s.future.slice(1), dirty: true, selection: filterSel(s.selection, nxt) };
    }),

  select: (refs, additive) =>
    set((s) => {
      if (!additive) return { selection: refs };
      const out = [...s.selection];
      for (const r of refs) {
        const i = out.findIndex((x) => x.id === r.id);
        if (i >= 0) out.splice(i, 1);
        else out.push(r);
      }
      return { selection: out };
    }),
  setTool: (tool) => set({ tool }),
  setView: (view) => set({ view }),
  setZoneKindForTool: (zoneKindForTool) => set({ zoneKindForTool }),
  setRightTab: (rightTab) => set({ rightTab }),
  setLeftTab: (leftTab) => set({ leftTab }),
  setSetting: (k, v) => get().commit(`setting ${k}`, (p) => void (p.settings[k] = v)),

  addItem: (type, at) => {
    const it = newItem(type, at);
    if (GATE_TYPES.includes(type)) {
      const used = new Set(get().project.items.map((i) => i.label));
      let n = 1;
      while (used.has(`Dock ${n}`)) n++;
      it.label = `Dock ${n}`;
    }
    get().commit(`add ${type}`, (p) => void p.items.push(it));
    set({ selection: [{ kind: 'item', id: it.id }], rightTab: 'properties' });
    return it.id;
  },
  placeAsset: (a, at) => {
    let refs: EntityRef[] = [];
    get().commit(`add ${a.name}`, (p) => void (refs = placeAssetIn(p, a, at)));
    // One ref per manual group is enough: selecting a member selects the whole assembly.
    const firstItem = refs.find((r) => r.kind === 'item');
    set({ selection: [...(firstItem ? [firstItem] : []), ...refs.filter((r) => r.kind !== 'item')], rightTab: 'properties' });
    useLibrary.getState().used(`asset:${a.id}`);
  },
  makeBulk: (itemId, layout) => {
    let gid: string | undefined;
    get().commit('bulk layout', (p) => void (gid = makeGroupFromItem(p, itemId, layout)));
    const p = get().project;
    const first = p.items.find((i) => i.groupId === gid);
    if (first) set({ selection: [{ kind: 'item', id: first.id }], rightTab: 'properties' });
    return gid;
  },
  updateGroup: (groupId, patch, unit) => {
    get().commit('bulk layout', (p) => {
      const g = p.groups.find((x) => x.id === groupId);
      const members = p.items.filter((i) => i.groupId === groupId);
      if (!g || !members.length) return;
      const { layout, ...rest } = patch;
      Object.assign(g, rest);
      if (layout) g.layout = { ...g.layout, ...layout };
      const t: Item = { ...structuredClone(members[0]), ...(unit ?? {}) };
      if (unit && ('length' in unit || 'width' in unit || 'height' in unit)) t.dimSource = 'user';
      for (const m of members) m.locked = g.locked;
      applyGroup(p, groupId, t);
      g.name = `${g.layout.quantity} × ${t.name}`;
    });
    // Keep a member selected so the panel stays on this group.
    const s = get();
    if (!s.selection.some((r) => s.project.items.some((i) => i.id === r.id))) {
      const first = s.project.items.find((i) => i.groupId === groupId);
      if (first) set({ selection: [{ kind: 'item', id: first.id }] });
    }
  },
  setInput: (k, v) => get().commit(`input ${k}`, (p) => void (p.inputs[k] = v)),
  setRack: (ids, patch) => get().commit('rack', (p) => {
    for (const it of p.items) if (ids.includes(it.id) && !it.locked) applyRack(it, patch);
  }),
  addAnnotation: (a) => {
    get().commit(`add ${a.kind}`, (p) => void p.annotations.push(a));
    set({ selection: [{ kind: 'annotation', id: a.id }], rightTab: 'properties' });
  },
  updateAnnotation: (id, fn, label = 'annotation') =>
    get().commit(label, (p) => {
      const a = p.annotations.find((x) => x.id === id);
      if (a) fn(a);
    }),
  addAsset: (a) => get().commit('add image', (p) => void p.assets.push(a)),
  reorderAnnotation: (id, dir) =>
    get().commit('order', (p) => {
      const list = [...p.annotations].sort((a, b) => a.z - b.z);
      const i = list.findIndex((a) => a.id === id);
      if (i < 0) return;
      const [a] = list.splice(i, 1);
      const j = dir === 'front' ? list.length : dir === 'back' ? 0 : dir === 'up' ? Math.min(list.length, i + 1) : Math.max(0, i - 1);
      list.splice(j, 0, a);
      list.forEach((x, k) => {
        const t = p.annotations.find((y) => y.id === x.id)!;
        t.z = k;
      });
    }),
  addZone: (z) => {
    get().commit('add zone', (p) => void p.zones.push(z));
    set({ selection: [{ kind: 'zone', id: z.id }], rightTab: 'properties' });
  },
  addWall: (w) => {
    const id = uid('wall');
    get().commit('add wall', (p) => void p.walls.push({ ...w, id }));
    set({ selection: [{ kind: 'wall', id }] });
  },
  addNote: (n) => {
    get().commit('add note', (p) => void p.notes.push(n));
    set({ rightTab: 'notes' });
  },
  deleteSelection: () => {
    const ids = new Set(expandGroups(get().project, get().selection).map((s) => s.id));
    if (!ids.size) return;
    get().commit('delete', (p) => {
      p.items = p.items.filter((i) => !ids.has(i.id) || i.locked);
      p.zones = p.zones.filter((z) => !ids.has(z.id) || z.locked);
      p.walls = p.walls.filter((w) => !ids.has(w.id) || w.locked);
      p.notes = p.notes.filter((n) => !ids.has(n.id));
      p.annotations = p.annotations.filter((a) => !ids.has(a.id) || a.locked);
      p.routes = p.routes.filter((r) => !ids.has(r.fromZoneId) && !ids.has(r.toZoneId));
      pruneGroups(p);
    });
    set({ selection: [] });
  },
  clipboard: null,
  copySelection: () => {
    const c = makeClip(get().project, expandGroups(get().project, get().selection));
    if (!c) return 0;
    clip = c;
    pasteCount = 0;
    try { localStorage.setItem(CLIP_KEY, JSON.stringify(c)); } catch { /* too large or blocked: the in-memory copy still works */ }
    set({ clipboard: { count: clipSize(c) } });
    return clipSize(c);
  },
  cutSelection: () => {
    if (get().copySelection()) get().deleteSelection();
  },
  pasteClipboard: (inPlace = false) => {
    const c = readClip();
    if (!c) return;
    // A copy pasted back into its own layout steps away from the original; elsewhere the first paste lands in place.
    const same = c.sourceProjectId === get().project.id;
    pasteCount += 1;
    const step = Math.max(1, get().project.settings.gridSize * 2);
    const off = inPlace ? 0 : step * (same ? pasteCount : pasteCount - 1);
    let refs: EntityRef[] = [];
    get().commit(inPlace ? 'paste in place' : 'paste', (p) => void (refs = pasteClip(p, c, off)));
    set({ selection: oneRefPerGroup(get().project, refs), rightTab: 'properties' });
  },
  duplicateSelection: () => {
    const sel = expandGroups(get().project, get().selection);
    const newSel: EntityRef[] = [];
    const off = Math.max(1, get().project.settings.gridSize * 2);
    get().commit('duplicate', (p) => {
      const groupMap = new Map<string, string>();
      for (const r of sel) {
        if (r.kind === 'item') {
          const it = p.items.find((i) => i.id === r.id);
          if (!it) continue;
          const c: Item = { ...structuredClone(it), id: uid('itm'), x: it.x + off, y: it.y + off, locked: false };
          if (it.groupId) {
            if (!groupMap.has(it.groupId)) {
              const ng = uid('grp');
              groupMap.set(it.groupId, ng);
              const bg = p.groups.find((g) => g.id === it.groupId);
              if (bg) p.groups.push({ ...structuredClone(bg), id: ng, x: bg.x + off, y: bg.y + off, locked: false });
            }
            c.groupId = groupMap.get(it.groupId);
          }
          p.items.push(c);
          newSel.push({ kind: 'item', id: c.id });
        } else if (r.kind === 'zone') {
          const z = p.zones.find((i) => i.id === r.id);
          if (!z) continue;
          const c: Zone = { ...structuredClone(z), id: uid('zn'), name: `${z.name} (copy)`, polygon: z.polygon.map((q) => ({ x: q.x + off, y: q.y + off })), locked: false };
          p.zones.push(c);
          newSel.push({ kind: 'zone', id: c.id });
        } else if (r.kind === 'annotation') {
          const a = p.annotations.find((i) => i.id === r.id);
          if (!a) continue;
          const c: Annotation = { ...structuredClone(a), id: uid('ann'), x: a.x + off, y: a.y + off, locked: false, z: Math.max(0, ...p.annotations.map((x) => x.z)) + 1 };
          p.annotations.push(c);
          newSel.push({ kind: 'annotation', id: c.id });
        } else if (r.kind === 'wall') {
          const w = p.walls.find((i) => i.id === r.id);
          if (!w) continue;
          const c: Wall = { ...structuredClone(w), id: uid('wall'), a: { x: w.a.x + off, y: w.a.y + off }, b: { x: w.b.x + off, y: w.b.y + off }, locked: false };
          p.walls.push(c);
          newSel.push({ kind: 'wall', id: c.id });
        }
      }
    });
    const p = get().project;
    const seenGroups = new Set<string>();
    set({
      selection: newSel.filter((r) => {
        const g = p.items.find((i) => i.id === r.id)?.groupId;
        if (!g || !p.groups.some((x) => x.id === g)) return true;
        if (seenGroups.has(g)) return false;
        seenGroups.add(g);
        return true;
      }),
    });
  },
  rotateSelection: (deg) =>
    get().commit('rotate', (p) => {
      const ids = new Set(get().selection.map((s) => s.id));
      const bulk = new Set(p.items.filter((i) => ids.has(i.id) && i.groupId && p.groups.some((g) => g.id === i.groupId)).map((i) => i.groupId!));
      for (const g of bulk) rotateGroup(p, g, deg);
      for (const it of p.items) if (ids.has(it.id) && !it.locked && !(it.groupId && bulk.has(it.groupId))) it.rotation = (((it.rotation + deg) % 360) + 360) % 360;
      for (const a of p.annotations) if (ids.has(a.id) && !a.locked) a.rotation = (((a.rotation + deg) % 360) + 360) % 360;
      for (const z of p.zones) {
        if (!ids.has(z.id) || z.locked) continue;
        const c = centroid(z.polygon);
        const r = (deg * Math.PI) / 180;
        z.polygon = z.polygon.map((q) => ({
          x: c.x + (q.x - c.x) * Math.cos(r) - (q.y - c.y) * Math.sin(r),
          y: c.y + (q.x - c.x) * Math.sin(r) + (q.y - c.y) * Math.cos(r),
        }));
      }
      for (const w of p.walls) {
        if (!ids.has(w.id) || w.locked) continue;
        // Turn the segment about its midpoint so length, thickness and height are kept.
        const m = { x: (w.a.x + w.b.x) / 2, y: (w.a.y + w.b.y) / 2 };
        const r = (deg * Math.PI) / 180;
        const turn = (q: { x: number; y: number }) => ({
          x: m.x + (q.x - m.x) * Math.cos(r) - (q.y - m.y) * Math.sin(r),
          y: m.y + (q.x - m.x) * Math.sin(r) + (q.y - m.y) * Math.cos(r),
        });
        w.a = turn(w.a);
        w.b = turn(w.b);
      }
    }),
  nudgeSelection: (dx, dy) =>
    get().commit('move', (p) => moveEntities(p, expandGroups(p, get().selection), dx, dy)),
  toggleLockSelection: () =>
    get().commit('lock', (p) => {
      const ids = new Set(get().selection.map((s) => s.id));
      const groups = new Set(p.items.filter((i) => ids.has(i.id) && i.groupId).map((i) => i.groupId));
      const all = [...p.items.filter((i) => ids.has(i.id) || (i.groupId && groups.has(i.groupId))), ...p.zones, ...p.walls, ...p.annotations].filter((e) => ids.has(e.id) || ('groupId' in e && e.groupId && groups.has(e.groupId)));
      const target = !all.every((e) => e.locked);
      for (const e of all) e.locked = target;
      for (const g of p.groups) if (groups.has(g.id)) g.locked = target;
    }),
  groupSelection: () => {
    const g = uid('grp');
    get().commit('group', (p) => {
      const ids = new Set(get().selection.map((s) => s.id));
      for (const it of p.items) if (ids.has(it.id)) it.groupId = g;
      pruneGroups(p);
    });
  },
  ungroupSelection: () =>
    get().commit('ungroup', (p) => {
      const ids = new Set(get().selection.map((s) => s.id));
      const groups = new Set(p.items.filter((i) => ids.has(i.id) && i.groupId).map((i) => i.groupId));
      for (const it of p.items) if (ids.has(it.id) || (it.groupId && groups.has(it.groupId))) delete it.groupId;
      pruneGroups(p);
    }),
  alignSelection: (mode) =>
    get().commit('align', (p) => {
      const ids = new Set(get().selection.filter((s) => s.kind === 'item').map((s) => s.id));
      const its = p.items.filter((i) => ids.has(i.id) && !i.locked);
      if (its.length < 2) return;
      const bb = its.map((i) => {
        const poly = rectPolygon(i.x, i.y, i.length, i.width, i.rotation);
        const xs = poly.map((q) => q.x), ys = poly.map((q) => q.y);
        return { i, minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
      });
      const minX = Math.min(...bb.map((b) => b.minX)), maxX = Math.max(...bb.map((b) => b.maxX));
      const minY = Math.min(...bb.map((b) => b.minY)), maxY = Math.max(...bb.map((b) => b.maxY));
      for (const b of bb) {
        if (mode === 'left') b.i.x += minX - b.minX;
        if (mode === 'right') b.i.x += maxX - b.maxX;
        if (mode === 'top') b.i.y += minY - b.minY;
        if (mode === 'bottom') b.i.y += maxY - b.maxY;
        if (mode === 'hcenter') b.i.y = (minY + maxY) / 2;
        if (mode === 'vcenter') b.i.x = (minX + maxX) / 2;
      }
    }),

  loadProject: (p) => {
    liveBase = null;
    const project = normaliseProject(p);
    reanchorGroups(project);
    set({ project, past: [], future: [], selection: [], dirty: false });
    storage.setCurrentId(p.id);
  },
  saveNow: () => {
    const p = get().project;
    storage.saveProject(p);
    set({ dirty: false, lastSavedAt: new Date().toISOString() });
  },
}));

function filterSel(sel: EntityRef[], p: Project) {
  const ids = new Set([...p.items, ...p.zones, ...p.walls, ...p.notes, ...p.annotations].map((e) => e.id));
  return sel.filter((s) => s.kind === 'building' || ids.has(s.id));
}

/** Include every item that shares a group with a selected item. */
let pasteCount = 0;

/** On start-up, pick up a clip saved by an earlier session or another tab so Paste is enabled. */
export function restoreClipboard() {
  const c = readClip();
  if (c) useStore.setState({ clipboard: { count: clipSize(c) } });
}

/** Keep one ref per group: selecting any member of a group selects all of it. */
function oneRefPerGroup(p: Project, refs: EntityRef[]): EntityRef[] {
  const seen = new Set<string>();
  return refs.filter((r) => {
    const g = r.kind === 'item' ? p.items.find((i) => i.id === r.id)?.groupId : undefined;
    if (!g) return true;
    if (seen.has(g)) return false;
    seen.add(g);
    return true;
  });
}

export function expandGroups(p: Project, sel: EntityRef[]): EntityRef[] {
  const groups = new Set(p.items.filter((i) => i.groupId && sel.some((s) => s.id === i.id)).map((i) => i.groupId));
  const extra = p.items.filter((i) => i.groupId && groups.has(i.groupId) && !sel.some((s) => s.id === i.id)).map((i) => ({ kind: 'item' as const, id: i.id }));
  return [...sel, ...extra];
}

export function moveEntities(p: Project, refs: EntityRef[], dx: number, dy: number) {
  const ids = new Set(refs.map((r) => r.id));
  for (const it of p.items) if (ids.has(it.id) && !it.locked) { it.x += dx; it.y += dy; }
  for (const z of p.zones) if (ids.has(z.id) && !z.locked) z.polygon = z.polygon.map((q) => ({ x: q.x + dx, y: q.y + dy }));
  for (const w of p.walls) if (ids.has(w.id) && !w.locked) { w.a = { x: w.a.x + dx, y: w.a.y + dy }; w.b = { x: w.b.x + dx, y: w.b.y + dy }; }
  for (const n of p.notes) if (ids.has(n.id) && n.at) n.at = { x: n.at.x + dx, y: n.at.y + dy };
  for (const a of p.annotations) if (ids.has(a.id) && !a.locked) { a.x += dx; a.y += dy; }
  // A bulk arrangement moves with its members.
  const moved = new Set(p.items.filter((i) => ids.has(i.id) && !i.locked && i.groupId).map((i) => i.groupId));
  for (const g of p.groups) {
    if (!moved.has(g.id) || (!dx && !dy)) continue;
    g.x += dx;
    g.y += dy;
    // Moved by hand: no longer tied to its target zone, so a later edit can never drop units for not fitting.
    if (g.layout.zoneId) {
      // Keep the current shape: automatic columns came from the zone's width.
      const first = p.items.find((i) => i.groupId === g.id);
      if (first && !g.layout.columns) g.layout.columns = evaluateGroup(p, { ...g, x: g.x - dx, y: g.y - dy }, first).columns;
      g.layout.zoneId = undefined;
      g.layout.fitWithinZone = false;
    }
  }
}

export const snap = (v: number, grid: number, on: boolean) => (on && grid > 0 ? Math.round(v / grid) * grid : v);
