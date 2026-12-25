'use client';
import { useLibrary } from '@/store/library';
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react';
import { Stage, Layer, Rect, Line, Group, Text as KText, Circle, Transformer, Shape, Arrow } from 'react-konva';
import Konva from 'konva';
import { useStore, snap, moveEntities, expandGroups } from '@/store/project';
import type { Annotation, EntityRef, Item, Project, Pt, Zone } from '@/lib/model/types';
import Annotations2D from './Annotations2D';
import { lineSegments, routeMarks } from '@/lib/model/routes';
import { newAnnotation, nextZ } from '@/lib/model/annotations';
import { bounds, centroid, dist, polygonArea, rectangleSides, rectPolygon } from '@/lib/geometry/polygon';
import { snapToWall } from '@/lib/geometry/walls';
import { catalogEntry } from '@/lib/model/catalog';
import { newNote, newZone } from '@/lib/model/factory';
import { fmt } from '@/lib/format';
import { exportRefs } from '@/lib/io/exportRefs';

// React's development double-mount destroys the first stage, and Konva then zeroes the buffer canvas the
// remounted stage still draws through. Production mounts once, so the memory release stays on there.
if (process.env.NODE_ENV !== 'production') (Konva as unknown as { releaseCanvasOnDestroy: boolean }).releaseCanvasOnDestroy = false;

type Drag =
  | { mode: 'pan'; sx: number; sy: number; ox: number; oy: number }
  | { mode: 'move'; start: Pt; refs: EntityRef[]; base: Project; moved: boolean }
  | { mode: 'rect'; start: Pt; cur: Pt }
  | { mode: 'wall'; start: Pt; cur: Pt }
  | { mode: 'measure'; start: Pt; cur: Pt }
  | { mode: 'shape'; start: Pt; cur: Pt };

const SEL = '#1553b6'; // the UI accent
const SHAPE_KIND = { 'shape-rect': 'rect', 'shape-ellipse': 'ellipse', 'shape-line': 'line', 'shape-arrow': 'arrow', 'shape-text': 'text' } as const;

function rectZoneGeom(z: Zone) {
  const s = rectangleSides(z.polygon);
  if (!s) return null;
  const c = centroid(z.polygon);
  const [a, b] = z.polygon;
  return { cx: c.x, cy: c.y, length: s.length, width: s.width, rotation: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI };
}

export default function Plan2D() {
  const project = useStore((s) => s.project);
  const selection = useStore((s) => s.selection);
  const tool = useStore((s) => s.tool);
  const zoneKind = useStore((s) => s.zoneKindForTool);
  const st = project.settings;

  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const trRef = useRef<Konva.Transformer>(null);
  const [size, setSize] = useState({ w: 800, h: 600 });
  const [view, setView] = useState({ scale: 8, ox: 40, oy: 40 });
  const [drag, setDrag] = useState<Drag | null>(null);
  const [poly, setPoly] = useState<Pt[]>([]);
  const [hover, setHover] = useState<Pt | null>(null);
  const [measure, setMeasure] = useState<{ a: Pt; b: Pt } | null>(null);
  const spaceDown = useRef(false);

  // Selecting one unit of a bulk arrangement highlights the whole arrangement.
  const selIds = useMemo(() => new Set(expandGroups(project, selection).map((s) => s.id)), [selection, project]);
  const bulkPreview = useStore((s) => s.bulkPreview);
  const g = st.gridSize;
  const sn = useCallback((p: Pt): Pt => ({ x: snap(p.x, g, st.snap), y: snap(p.y, g, st.snap) }), [g, st.snap]);

  // Resize observer
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // True until the user pans or zooms; while true the plan keeps re-fitting as the canvas or building changes size.
  const autoFit = useRef(true);
  const fit = useCallback(() => {
    const b = bounds(project.building.outline);
    if (!Number.isFinite(b.width) || b.width <= 0) return;
    // Leave room on the left for the floating tool dock.
    const narrow = size.w < 520;
    const padL = narrow ? 64 : 84, padR = narrow ? 36 : 56, pad = narrow ? 40 : 60;
    const scale = Math.min((size.w - padL - padR) / b.width, (size.h - pad * 2) / b.height);
    autoFit.current = true;
    setView({ scale, ox: padL + (size.w - padL - padR - b.width * scale) / 2 - b.minX * scale, oy: (size.h - b.height * scale) / 2 - b.minY * scale });
  }, [project.building.outline, size]);

  // Fit when the project changes identity, and keep fitting on resize until the user takes over the view.
  const fittedFor = useRef<string>('');
  useEffect(() => {
    if (size.w <= 100) return;
    if (fittedFor.current !== project.id || autoFit.current) {
      fittedFor.current = project.id;
      fit();
    }
  }, [project.id, size.w, size.h, fit]);
  useEffect(() => {
    exportRefs.fit2d = fit;
  }, [fit]);
  useEffect(() => {
    exportRefs.stage = stageRef.current;
    exportRefs.view2d = view;
  });

  // Attach transformer to the single selected item / rectangular zone.
  useEffect(() => {
    const tr = trRef.current;
    const stage = stageRef.current;
    if (!tr || !stage) return;
    let node: Konva.Node | undefined;
    if (selection.length === 1 && tool === 'select') {
      const s = selection[0];
      const ent = s.kind === 'item' ? project.items.find((i) => i.id === s.id) : s.kind === 'zone' ? project.zones.find((z) => z.id === s.id) : s.kind === 'annotation' ? project.annotations.find((a) => a.id === s.id) : undefined;
      const inBulk = s.kind === 'item' && !!(ent as Item | undefined)?.groupId && project.groups.some((g) => g.id === (ent as Item).groupId);
      const freeShape = s.kind === 'annotation' && ['polygon', 'line', 'arrow'].includes((ent as Annotation | undefined)?.kind ?? '');
      if (ent && !ent.locked && !inBulk && !freeShape) {
        node = stage.findOne(`#n-${s.id}`) ?? undefined;
      }
    }
    tr.nodes(node ? [node] : []);
    tr.getLayer()?.batchDraw();
  }, [selection, project, tool]);

  // Keyboard: Enter / Escape for polygon tools, space to pan
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement)?.closest('input,textarea,select')) return;
      if (e.key === ' ') spaceDown.current = true;
      if (e.key === 'Enter' && poly.length >= 3) finishPoly();
      if (e.key === 'Escape') {
        setPoly([]);
        setDrag(null);
        setMeasure(null);
      }
      if (e.key === 'f' && !e.metaKey && !e.ctrlKey) fit();
    };
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ') spaceDown.current = false;
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  });

  const toWorld = (clientX: number, clientY: number): Pt => {
    const r = wrapRef.current!.getBoundingClientRect();
    return { x: (clientX - r.left - view.ox) / view.scale, y: (clientY - r.top - view.oy) / view.scale };
  };
  const pointer = (): Pt => {
    const p = stageRef.current!.getPointerPosition()!;
    return { x: (p.x - view.ox) / view.scale, y: (p.y - view.oy) / view.scale };
  };

  function finishPoly() {
    const pts = poly;
    setPoly([]);
    if (pts.length < 3 || polygonArea(pts) <= 0) return;
    const s = useStore.getState();
    if (tool === 'shape-polygon') {
      const c = centroid(pts);
      s.addAnnotation(newAnnotation('polygon', c, nextZ(s.project.annotations), { points: pts.map((q) => ({ x: q.x - c.x, y: q.y - c.y })) }));
    } else if (tool === 'outline') {
      s.commit('building outline', (p) => {
        p.building.outline = pts;
        p.building.dimSource = 'user';
      });
      s.select([{ kind: 'building', id: 'building' }]);
    } else {
      s.addZone(newZone(zoneKind, pts));
    }
    s.setTool('select');
  }

  // ---- Pointer handling on stage
  const onWheel = (e: Konva.KonvaEventObject<WheelEvent>) => {
    e.evt.preventDefault();
    const p = stageRef.current!.getPointerPosition()!;
    if (e.evt.ctrlKey || e.evt.metaKey || Math.abs(e.evt.deltaY) > 0) {
      if (!e.evt.ctrlKey && !e.evt.metaKey && Math.abs(e.evt.deltaX) > Math.abs(e.evt.deltaY) / 2) {
        autoFit.current = false;
        setView((v) => ({ ...v, ox: v.ox - e.evt.deltaX, oy: v.oy - e.evt.deltaY }));
        return;
      }
      const factor = Math.exp(-e.evt.deltaY * (e.evt.ctrlKey ? 0.01 : 0.0015));
      autoFit.current = false;
      setView((v) => {
        const scale = Math.min(400, Math.max(0.5, v.scale * factor));
        const wx = (p.x - v.ox) / v.scale, wy = (p.y - v.oy) / v.scale;
        return { scale, ox: p.x - wx * scale, oy: p.y - wy * scale };
      });
    }
  };

  const startPan = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    const p = stageRef.current!.getPointerPosition()!;
    setDrag({ mode: 'pan', sx: p.x, sy: p.y, ox: view.ox, oy: view.oy });
    e.cancelBubble = true;
  };

  const onStageDown = (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    const btn = 'button' in e.evt ? (e.evt as MouseEvent).button : 0;
    if (btn === 1 || btn === 2 || spaceDown.current || tool === 'pan') return startPan(e);
    const w = pointer();
    const sw = sn(w);
    const s = useStore.getState();
    if (tool === 'rect-zone') return setDrag({ mode: 'rect', start: sw, cur: sw });
    if (tool === 'wall') return setDrag({ mode: 'wall', start: sw, cur: sw });
    if (tool === 'measure') {
      setMeasure(null);
      return setDrag({ mode: 'measure', start: sw, cur: sw });
    }
    if (tool in SHAPE_KIND) return setDrag({ mode: 'shape', start: sw, cur: sw });
    if (tool === 'poly-zone' || tool === 'outline' || tool === 'shape-polygon') {
      if (poly.length >= 3 && dist(poly[0], sw) * view.scale < 10) return finishPoly();
      return setPoly([...poly, sw]);
    }
    if (tool === 'note') {
      const sel = s.selection[0];
      s.addNote(newNote({ at: w, targetId: sel && sel.kind !== 'building' ? sel.id : undefined, title: 'Note' }));
      s.setTool('select');
      return;
    }
    // Select tool: empty canvas → deselect + pan
    if (e.target === stageRef.current || e.target.name() === 'bg') {
      if (!('shiftKey' in e.evt) || !(e.evt as MouseEvent).shiftKey) s.select([]);
      startPan(e);
    }
  };

  const onEntityDown = (ref: EntityRef, locked: boolean) => (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => {
    if (tool !== 'select') return;
    const btn = 'button' in e.evt ? (e.evt as MouseEvent).button : 0;
    if (btn !== 0 || spaceDown.current) return;
    e.cancelBubble = true;
    const s = useStore.getState();
    const shift = 'shiftKey' in e.evt && (e.evt as MouseEvent).shiftKey;
    let sel = s.selection;
    if (shift) {
      s.select([ref], true);
      return;
    }
    if (!selIds.has(ref.id)) {
      sel = [ref];
      s.select(sel);
    }
    if (locked) return;
    s.beginLive();
    setDrag({ mode: 'move', start: pointer(), refs: expandGroups(s.project, sel), base: s.project, moved: false });
  };

  const onStageMove = () => {
    const stage = stageRef.current;
    if (!stage?.getPointerPosition()) return;
    const w = pointer();
    setHover(sn(w));
    if (!drag) return;
    if (drag.mode === 'pan') {
      const p = stage.getPointerPosition()!;
      autoFit.current = false;
      setView((v) => ({ ...v, ox: drag.ox + p.x - drag.sx, oy: drag.oy + p.y - drag.sy }));
    } else if (drag.mode === 'move') {
      let dx = w.x - drag.start.x, dy = w.y - drag.start.y;
      // Snap the primary entity's reference point to the grid.
      const first = drag.refs[0];
      const it = drag.base.items.find((i) => i.id === first.id);
      const z = drag.base.zones.find((i) => i.id === first.id);
      const ref = it ? { x: it.x, y: it.y } : z ? bounds(z.polygon) && { x: bounds(z.polygon).minX, y: bounds(z.polygon).minY } : drag.start;
      if (st.snap) {
        dx = snap(ref.x + dx, g, true) - ref.x;
        dy = snap(ref.y + dy, g, true) - ref.y;
      }
      const base = drag.base;
      useStore.getState().live((p) => {
        p.items = structuredClone(base.items);
        p.zones = structuredClone(base.zones);
        p.walls = structuredClone(base.walls);
        p.notes = structuredClone(base.notes);
        p.annotations = structuredClone(base.annotations);
        p.groups = structuredClone(base.groups);
        moveEntities(p, drag.refs, dx, dy);
      });
      if (!drag.moved && (dx || dy)) setDrag({ ...drag, moved: true });
    } else {
      setDrag({ ...drag, cur: sn(w) });
    }
  };

  const onStageUp = (finalPt?: Pt) => {
    const s = useStore.getState();
    if (!drag) return;
    if (finalPt && (drag.mode === 'rect' || drag.mode === 'wall' || drag.mode === 'measure' || drag.mode === 'shape')) drag.cur = finalPt;
    if (drag.mode === 'shape' && tool in SHAPE_KIND) {
      const kind = SHAPE_KIND[tool as keyof typeof SHAPE_KIND];
      const a0 = drag.start, a1 = drag.cur;
      const z = nextZ(s.project.annotations);
      if (kind === 'line' || kind === 'arrow') {
        if (dist(a0, a1) > 0.05) s.addAnnotation(newAnnotation(kind, a0, z, { points: [{ x: 0, y: 0 }, { x: a1.x - a0.x, y: a1.y - a0.y }] }));
      } else {
        const w = Math.abs(a1.x - a0.x), h = Math.abs(a1.y - a0.y);
        const tiny = w < 0.2 || h < 0.2;
        if (kind === 'text') s.addAnnotation(newAnnotation('text', tiny ? a0 : { x: (a0.x + a1.x) / 2, y: (a0.y + a1.y) / 2 }, z, tiny ? {} : { width: w, height: h }));
        else if (!tiny) s.addAnnotation(newAnnotation(kind, { x: (a0.x + a1.x) / 2, y: (a0.y + a1.y) / 2 }, z, { width: w, height: h }));
      }
      s.setTool('select');
      setDrag(null);
      return;
    }
    if (drag.mode === 'move') {
      // Doors, windows and gates snap onto the exterior wall after a move.
      if (drag.moved) {
        s.live((p) => {
          for (const r of drag.refs) {
            const it = p.items.find((i) => i.id === r.id);
            if (!it) continue;
            const sw = snapToWall(it, p.building.outline);
            if (sw) Object.assign(it, sw);
          }
        });
      }
      s.endLive();
    } else if (drag.mode === 'rect') {
      const x = Math.min(drag.start.x, drag.cur.x), y = Math.min(drag.start.y, drag.cur.y);
      const w = Math.abs(drag.cur.x - drag.start.x), h = Math.abs(drag.cur.y - drag.start.y);
      if (w > 0 && h > 0) {
        s.addZone(newZone(zoneKind, [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }]));
        s.setTool('select');
      }
    } else if (drag.mode === 'wall') {
      if (dist(drag.start, drag.cur) > 0) s.addWall({ a: drag.start, b: drag.cur, thickness: 0.15, height: Math.min(3, s.project.building.clearHeight), color: '#e7e2d8', locked: false });
    } else if (drag.mode === 'measure') {
      setMeasure({ a: drag.start, b: drag.cur });
    }
    setDrag(null);
  };

  // Finish drags even when the pointer is released outside the canvas.
  const upRef = useRef(onStageUp);
  upRef.current = onStageUp;
  useEffect(() => {
    if (!drag) return;
    const h = (e: MouseEvent | TouchEvent) => {
      const t = 'changedTouches' in e ? e.changedTouches[0] : (e as MouseEvent);
      upRef.current(t ? sn(toWorld(t.clientX, t.clientY)) : undefined);
    };
    window.addEventListener('mouseup', h);
    window.addEventListener('touchend', h);
    return () => {
      window.removeEventListener('mouseup', h);
      window.removeEventListener('touchend', h);
    };
  }, [drag]);

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const type = e.dataTransfer.getData('application/x-plan-item');
    const zk = e.dataTransfer.getData('application/x-plan-zone');
    const assetId = e.dataTransfer.getData('application/x-plan-asset');
    const w = sn(toWorld(e.clientX, e.clientY));
    const s = useStore.getState();
    const asset = assetId ? useLibrary.getState().assets.find((a) => a.id === assetId) : undefined;
    if (asset) {
      s.placeAsset(asset, w);
    } else if (type) {
      const id = s.addItem(type, w);
      useLibrary.getState().used(`cat:${type}`);
      s.live((p) => {
        const it = p.items.find((i) => i.id === id)!;
        const sw = snapToWall(it, p.building.outline, 6);
        if (sw) Object.assign(it, sw);
      });
      s.endLive();
    } else if (zk) {
      s.setZoneKindForTool(zk as Zone['kind']);
      s.setTool('rect-zone');
    }
  };

  // ---- Transformer end
  const onTransformEnd = (ref: EntityRef) => (e: Konva.KonvaEventObject<Event>) => {
    const n = e.target;
    const sx = n.scaleX(), sy = n.scaleY();
    n.scaleX(1);
    n.scaleY(1);
    const s = useStore.getState();
    const r = (v: number) => Math.max(g > 0 && st.snap ? g : 0.05, snap(v, g, st.snap));
    if (ref.kind === 'item') {
      s.commit('resize item', (p) => {
        const it = p.items.find((i) => i.id === ref.id)!;
        it.length = r(it.length * sx);
        it.width = r(it.width * sy);
        it.rotation = ((Math.round(n.rotation() * 100) / 100) % 360 + 360) % 360;
        it.x = n.x();
        it.y = n.y();
        it.dimSource = 'user';
      });
    } else if (ref.kind === 'annotation') {
      s.updateAnnotation(ref.id, (a) => {
        if (a.kind === 'logo') {
          const k = Math.abs(Math.abs(sx - 1) > Math.abs(sy - 1) ? sx : sy);
          a.width *= k;
          a.height *= k;
        } else {
          a.width = Math.max(0.05, a.width * sx);
          a.height = Math.max(0.05, a.height * sy);
        }
        a.rotation = ((Math.round(n.rotation() * 100) / 100) % 360 + 360) % 360;
        a.x = n.x();
        a.y = n.y();
      }, 'resize');
    } else if (ref.kind === 'zone') {
      s.commit('resize zone', (p) => {
        const z = p.zones.find((i) => i.id === ref.id)!;
        const gm = rectZoneGeom(z)!;
        const L = r(gm.length * sx), W = r(gm.width * sy);
        const rot = n.rotation();
        // Konva rect origin is its centre (offset) → keep centre at node position.
        let cx = n.x(), cy = n.y();
        if (Math.abs(rot % 90) < 1e-6) {
          // Axis-aligned: snap the corner, not the centre.
          const swap = Math.abs(rot % 180) > 1e-6;
          const hw = (swap ? W : L) / 2, hh = (swap ? L : W) / 2;
          cx = snap(cx - hw, g, st.snap) + hw;
          cy = snap(cy - hh, g, st.snap) + hh;
        }
        z.polygon = rectPolygon(cx, cy, L, W, rot);
      });
    }
  };

  // Stable handle so memoised item shapes do not re-render just because these closures changed.
  const handlers = useRef({ onEntityDown, onTransformEnd });
  handlers.current = { onEntityDown, onTransformEnd };

  // ---- Render helpers
  const px = (n: number) => n / view.scale; // screen px → world m
  const b = project.building;
  const outline = b.outline;
  const bb = bounds(outline);

  const visible = {
    minX: -view.ox / view.scale,
    minY: -view.oy / view.scale,
    maxX: (size.w - view.ox) / view.scale,
    maxY: (size.h - view.oy) / view.scale,
  };

  let gridStep = g || 1;
  while (gridStep * view.scale < 8) gridStep *= gridStep < 1 ? 2 : 5;

  // Zone names sit on the top edge of the zone, so they stay clear of what stands inside it.
  const zoneLabel = (z: Zone) => {
    const zb = bounds(z.polygon), a = `${fmt(polygonArea(z.polygon), 0)} m²`, room = zb.width * view.scale - 12;
    const full = textWidth(z.name, 12) + textWidth(a, 12) + 24, short = textWidth(z.name, 12) + 14;
    if (room < 34 || (room < short && room < 64)) return null;
    const w = Math.min(room >= full ? full : short, room);
    return (
      <Group key={`zl-${z.id}`} x={zb.minX + px(6)} y={zb.minY - px(3)} listening={false}>
        <Rect width={px(w)} height={px(19)} fill="#ffffff" opacity={0.94} cornerRadius={px(6)} stroke="#c9d0da" strokeWidth={1} strokeScaleEnabled={false} />
        <Text x={px(7)} y={px(4)} width={px(w - 12)} text={z.name} fontSize={px(12)} fontStyle="600" fill="#1b1f27" wrap="none" ellipsis />
        {w === full && <Text x={px(textWidth(z.name, 12) + 15)} y={px(4)} text={a} fontSize={px(12)} fill="#545c69" />}
      </Group>
    );
  };

  const dimLine = (a: Pt, c: Pt, offset: number, key: string, color = '#495057') => {
    const dx = c.x - a.x, dy = c.y - a.y;
    const L = Math.hypot(dx, dy);
    if (L * view.scale < 30) return null;
    const nx = -dy / L, ny = dx / L;
    const o = px(offset);
    const p1 = { x: a.x + nx * o, y: a.y + ny * o }, p2 = { x: c.x + nx * o, y: c.y + ny * o };
    let ang = (Math.atan2(dy, dx) * 180) / Math.PI;
    if (ang > 90 || ang < -90) ang += 180;
    return (
      <Group key={key} listening={false}>
        <Line points={[a.x, a.y, p1.x, p1.y]} stroke={color} strokeWidth={0.6} strokeScaleEnabled={false} opacity={0.5} />
        <Line points={[c.x, c.y, p2.x, p2.y]} stroke={color} strokeWidth={0.6} strokeScaleEnabled={false} opacity={0.5} />
        <Arrow points={[p1.x, p1.y, p2.x, p2.y]} stroke={color} fill={color} strokeWidth={1} strokeScaleEnabled={false} pointerAtBeginning pointerLength={px(6)} pointerWidth={px(5)} />
        <Group x={(p1.x + p2.x) / 2} y={(p1.y + p2.y) / 2} rotation={ang}>
          <Rect x={-px(30)} y={-px(8)} width={px(60)} height={px(14)} fill="#ffffffdd" cornerRadius={px(3)} />
          <Text text={`${fmt(L, 2)} m`} fontSize={px(11)} fill={color} width={px(60)} align="center" offsetX={px(30)} offsetY={px(6)} />
        </Group>
      </Group>
    );
  };

  const selectedRefs = selection;
  const selItems = project.items.filter((i) => selIds.has(i.id));
  const selZones = project.zones.filter((z) => selIds.has(z.id));
  const buildingSelected = selection.some((s) => s.kind === 'building');
  const editVerticesOf: { id: string; pts: Pt[]; locked: boolean } | null = buildingSelected
    ? { id: 'building', pts: outline, locked: false }
    : selZones.length === 1 && !rectZoneGeom(selZones[0])
      ? { id: selZones[0].id, pts: selZones[0].polygon, locked: selZones[0].locked }
      : null;

  const setVertex = (id: string, i: number, pt: Pt) =>
    useStore.getState().live((p) => {
      if (id === 'building') {
        p.building.outline[i] = pt;
        p.building.dimSource = 'user';
      } else {
        const z = p.zones.find((x) => x.id === id);
        if (z) z.polygon[i] = pt;
      }
    });

  const cursor = tool === 'pan' || drag?.mode === 'pan' ? 'grabbing' : tool === 'select' ? 'default' : 'crosshair';

  return (
    <div
      ref={wrapRef}
      className="absolute inset-0"
      style={{ cursor, background: 'var(--canvas)' }}
      onDragOver={(e) => e.preventDefault()}
      onDrop={onDrop}
      onContextMenu={(e) => e.preventDefault()}
    >
      {/* Konva cannot draw buffered shapes into a 0 × 0 stage, so wait until the container has a size. */}
      {size.w > 0 && size.h > 0 && <Stage
        ref={stageRef}
        width={size.w}
        height={size.h}
        x={view.ox}
        y={view.oy}
        scaleX={view.scale}
        scaleY={view.scale}
        onWheel={onWheel}
        onMouseDown={onStageDown}
        onTouchStart={onStageDown}
        onMouseMove={onStageMove}
        onTouchMove={onStageMove}
        onMouseLeave={() => setHover(null)}
        onDblClick={() => {
          if ((tool === 'poly-zone' || tool === 'outline' || tool === 'shape-polygon') && poly.length >= 3) finishPoly();
        }}
      >
        {/* Grid */}
        <Layer listening={false}>
          {st.showGrid && (
            <Shape
              sceneFunc={(ctx, shape) => {
                const sx = Math.floor(visible.minX / gridStep) * gridStep;
                const sy = Math.floor(visible.minY / gridStep) * gridStep;
                ctx.beginPath();
                for (let x = sx; x <= visible.maxX; x += gridStep) {
                  ctx.moveTo(x, visible.minY);
                  ctx.lineTo(x, visible.maxY);
                }
                for (let y = sy; y <= visible.maxY; y += gridStep) {
                  ctx.moveTo(visible.minX, y);
                  ctx.lineTo(visible.maxX, y);
                }
                ctx.strokeShape(shape);
              }}
              stroke="#dfe3e8"
              strokeWidth={0.5}
              strokeScaleEnabled={false}
            />
          )}
          {st.showGrid && (
            <Shape
              sceneFunc={(ctx, shape) => {
                const step = gridStep * 10 >= 10 ? Math.max(10, gridStep * 10) : 10;
                const sx = Math.floor(visible.minX / step) * step;
                const sy = Math.floor(visible.minY / step) * step;
                ctx.beginPath();
                for (let x = sx; x <= visible.maxX; x += step) {
                  ctx.moveTo(x, visible.minY);
                  ctx.lineTo(x, visible.maxY);
                }
                for (let y = sy; y <= visible.maxY; y += step) {
                  ctx.moveTo(visible.minX, y);
                  ctx.lineTo(visible.maxX, y);
                }
                ctx.strokeShape(shape);
              }}
              stroke="#c9ced6"
              strokeWidth={0.8}
              strokeScaleEnabled={false}
            />
          )}
        </Layer>

        <Layer>
          {/* Building */}
          <Line
            name="bg"
            points={outline.flatMap((q) => [q.x, q.y])}
            closed
            fill={b.floorColor}
            opacity={0.55}
            perfectDrawEnabled={false}
            onMouseDown={(e) => {
              if (tool === 'select' && e.evt.detail === 2) useStore.getState().select([{ kind: 'building', id: 'building' }]);
            }}
          />
          {st.showWalls && (
            <Line
              points={outline.flatMap((q) => [q.x, q.y])}
              closed
              stroke={buildingSelected ? SEL : '#495057'}
              strokeWidth={Math.max(b.wallThickness, px(2))}
              lineJoin="miter"
              onMouseDown={(e) => {
                if (tool !== 'select') return;
                e.cancelBubble = true;
                useStore.getState().select([{ kind: 'building', id: 'building' }]);
              }}
              hitStrokeWidth={px(10)}
            />
          )}

          {/* Zones */}
          {st.showZones &&
            project.zones.filter((z) => z.visible).map((z) => {
              const sel = selIds.has(z.id);
              const rg = rectZoneGeom(z);
              const common = {
                fill: z.color,
                opacity: 0.75,
                perfectDrawEnabled: false,
                stroke: sel ? SEL : '#868e96',
                strokeWidth: sel ? 2 : 1,
                strokeScaleEnabled: false,
                dash: z.kind === 'reserved' ? [6, 4] : undefined,
                onMouseDown: onEntityDown({ kind: 'zone', id: z.id }, z.locked),
                onTouchStart: onEntityDown({ kind: 'zone', id: z.id }, z.locked),
              };
              return rg ? (
                <Rect key={z.id} id={`n-${z.id}`} x={rg.cx} y={rg.cy} width={rg.length} height={rg.width} offsetX={rg.length / 2} offsetY={rg.width / 2} rotation={rg.rotation} {...common} onTransformEnd={onTransformEnd({ kind: 'zone', id: z.id })} />
              ) : (
                <Line key={z.id} id={`n-${z.id}`} points={z.polygon.flatMap((q) => [q.x, q.y])} closed {...common} />
              );
            })}

          {/* Interior walls */}
          {st.showWalls &&
            project.walls.map((w) => (
              <Line
                key={w.id}
                id={`n-${w.id}`}
                points={[w.a.x, w.a.y, w.b.x, w.b.y]}
                stroke={selIds.has(w.id) ? SEL : '#495057'}
                strokeWidth={Math.max(w.thickness, px(2))}
                hitStrokeWidth={Math.max(w.thickness, px(10))}
                onMouseDown={onEntityDown({ kind: 'wall', id: w.id }, w.locked)}
                onTouchStart={onEntityDown({ kind: 'wall', id: w.id }, w.locked)}
              />
            ))}

          {/* Clearances */}
          {st.showItems && st.showClearances &&
            project.items.filter((i) => i.clearance).map((i) => (
              <Rect key={`c-${i.id}`} x={i.x} y={i.y} rotation={i.rotation} width={i.length + 2 * i.clearance!} height={i.width + 2 * i.clearance!} offsetX={(i.length + 2 * i.clearance!) / 2} offsetY={(i.width + 2 * i.clearance!) / 2} stroke="#f08c00" strokeWidth={1} dash={[4, 3]} strokeScaleEnabled={false} listening={false} />
            ))}

          {/* Items */}
          {st.showItems &&
            [...project.items].sort((a, b) => Number(!!catalogEntry(b.type)?.route) - Number(!!catalogEntry(a.type)?.route)).map((i) => (
              <ItemShape key={i.id} i={i} sel={selIds.has(i.id)} scale={view.scale} labels={st.showLabels} h={handlers} />
            ))}

          {st.showZones && st.showLabels && project.zones.filter((z) => z.visible).map(zoneLabel)}

          {/* Notes */}
          {project.notes.map((n) => {
            const target = n.targetId ? [...project.items, ...project.zones].find((e) => e.id === n.targetId) : undefined;
            const at = n.at ?? (target ? ('polygon' in target ? centroid(target.polygon) : { x: target.x, y: target.y }) : null);
            if (!at) return null;
            const col = n.status === 'Completed' ? '#2b8a3e' : n.status === 'Approved' ? '#1971c2' : n.priority === 'Critical' || n.priority === 'High' ? '#e03131' : '#f08c00';
            return (
              <Group
                key={n.id}
                x={at.x}
                y={at.y}
                onMouseDown={(e) => {
                  e.cancelBubble = true;
                  const s = useStore.getState();
                  s.select([{ kind: 'note', id: n.id }]);
                  s.setRightTab('notes');
                }}
              >
                <Circle radius={px(9)} fill={col} stroke="#fff" strokeWidth={2} strokeScaleEnabled={false} offsetY={px(12)} />
                <Text text="✎" fontSize={px(11)} fill="#fff" offsetX={px(5)} offsetY={px(18)} />
              </Group>
            );
          })}

          {/* Shapes, text and logos (decoration) */}
          <Annotations2D
            list={project.annotations}
            assets={project.assets}
            selIds={selIds}
            sel={SEL}
            onDown={onEntityDown}
            onTransformEnd={onTransformEnd}
            onEditText={(a) => {
              const t = window.prompt('Text', a.text ?? '');
              if (t !== null) useStore.getState().updateAnnotation(a.id, (x) => void (x.text = t), 'text');
            }}
          />

          {/* Outline of the selected bulk arrangement */}
          {project.groups.filter((g) => project.items.some((i) => i.groupId === g.id && selIds.has(i.id))).map((g) => {
            const m = project.items.filter((i) => i.groupId === g.id);
            const pts = m.flatMap((i) => rectPolygon(i.x, i.y, i.length, i.width, i.rotation));
            const bx = bounds(pts);
            return <Rect key={`go-${g.id}`} x={bx.minX - px(4)} y={bx.minY - px(4)} width={bx.width + px(8)} height={bx.height + px(8)} stroke={SEL} strokeWidth={1.5} dash={[6, 4]} strokeScaleEnabled={false} listening={false} />;
          })}

          {/* Dimensions */}
          {st.showDimensions && outline.map((q, i) => dimLine(q, outline[(i + 1) % outline.length], signedOffset(outline) * 22, `bd-${i}`))}
          {st.showDimensions && selItems.length === 1 && (() => {
            const it = selItems[0];
            const r = rectPolygon(it.x, it.y, it.length, it.width, it.rotation);
            return [dimLine(r[0], r[1], -14, 'sd1', SEL), dimLine(r[1], r[2], -14, 'sd2', SEL)];
          })()}
          {st.showDimensions && selZones.length === 1 && selZones[0].polygon.map((q, i, arr) => dimLine(q, arr[(i + 1) % arr.length], -14, `zd-${i}`, SEL))}
          {/* Distance from selected item to building edges (horizontal / vertical) */}
          {st.showDimensions && selItems.length === 1 && rectangleSides(outline) && (() => {
            const it = selItems[0];
            const fp = bounds(rectPolygon(it.x, it.y, it.length, it.width, it.rotation));
            return [
              dimLine({ x: bb.minX, y: it.y }, { x: fp.minX, y: it.y }, 0, 'dl', '#7048e8'),
              dimLine({ x: fp.maxX, y: it.y }, { x: bb.maxX, y: it.y }, 0, 'dr', '#7048e8'),
              dimLine({ x: it.x, y: bb.minY }, { x: it.x, y: fp.minY }, 0, 'dt', '#7048e8'),
              dimLine({ x: it.x, y: fp.maxY }, { x: it.x, y: bb.maxY }, 0, 'db', '#7048e8'),
            ];
          })()}

          {/* Vertex handles */}
          {editVerticesOf && !editVerticesOf.locked && tool === 'select' && (
            <Group>
              {editVerticesOf.pts.map((q, i, arr) => {
                const nx = arr[(i + 1) % arr.length];
                const mid = { x: (q.x + nx.x) / 2, y: (q.y + nx.y) / 2 };
                return (
                  <Circle
                    key={`m-${i}`}
                    x={mid.x}
                    y={mid.y}
                    radius={px(4)}
                    fill="#fff"
                    stroke={SEL}
                    strokeWidth={1}
                    strokeScaleEnabled={false}
                    opacity={0.8}
                    perfectDrawEnabled={false}
                    onMouseDown={(e) => {
                      e.cancelBubble = true;
                      const id = editVerticesOf.id;
                      useStore.getState().commit('insert vertex', (p) => {
                        const pts = id === 'building' ? p.building.outline : p.zones.find((z) => z.id === id)!.polygon;
                        pts.splice(i + 1, 0, sn(mid));
                      });
                    }}
                  />
                );
              })}
              {editVerticesOf.pts.map((q, i) => (
                <Rect
                  key={`v-${i}`}
                  x={q.x}
                  y={q.y}
                  width={px(10)}
                  height={px(10)}
                  offsetX={px(5)}
                  offsetY={px(5)}
                  fill={SEL}
                  stroke="#fff"
                  strokeWidth={1.5}
                  strokeScaleEnabled={false}
                  draggable
                  onMouseDown={(e) => (e.cancelBubble = true)}
                  onDragStart={() => useStore.getState().beginLive()}
                  onDragMove={(e) => {
                    const pt = sn({ x: e.target.x(), y: e.target.y() });
                    e.target.position(pt);
                    setVertex(editVerticesOf.id, i, pt);
                  }}
                  onDragEnd={() => useStore.getState().endLive()}
                  onDblClick={() => {
                    if (editVerticesOf.pts.length <= 3) return;
                    const id = editVerticesOf.id;
                    useStore.getState().commit('delete vertex', (p) => {
                      const pts = id === 'building' ? p.building.outline : p.zones.find((z) => z.id === id)!.polygon;
                      pts.splice(i, 1);
                    });
                  }}
                />
              ))}
            </Group>
          )}

          <Transformer
            ref={trRef}
            rotateEnabled
            rotationSnaps={[0, 45, 90, 135, 180, 225, 270, 315]}
            rotationSnapTolerance={4}
            keepRatio={false}
            ignoreStroke
            flipEnabled={false}
            anchorSize={8}
            borderStroke={SEL}
            anchorStroke={SEL}
            boundBoxFunc={(o, n) => (n.width < 4 || n.height < 4 ? o : n)}
          />
        </Layer>

        {/* Drafting overlays */}
        <Layer listening={false}>
          {bulkPreview && (
            <Group>
              <Line points={bulkPreview.outline.flatMap((q) => [q.x, q.y])} closed stroke={SEL} strokeWidth={1} dash={[5, 4]} strokeScaleEnabled={false} />
              <Shape
                sceneFunc={(ctx) => {
                  for (const [fillC, want] of [['rgba(71,51,255,0.26)', true], ['rgba(215,0,21,0.35)', false]] as const) {
                    ctx.beginPath();
                    bulkPreview.rects.forEach((r, k) => {
                      if (bulkPreview.ok[k] !== want) return;
                      ctx.moveTo(r[0].x, r[0].y);
                      for (let j = 1; j < r.length; j++) ctx.lineTo(r[j].x, r[j].y);
                      ctx.closePath();
                    });
                    ctx.fillStyle = fillC;
                    ctx.fill();
                  }
                }}
              />
            </Group>
          )}
          {drag?.mode === 'shape' && (() => {
            const a0 = drag.start, a1 = drag.cur;
            if (tool === 'shape-line' || tool === 'shape-arrow') return <Arrow points={[a0.x, a0.y, a1.x, a1.y]} stroke={SEL} fill={SEL} strokeWidth={2} strokeScaleEnabled={false} pointerLength={tool === 'shape-arrow' ? px(10) : 0} pointerWidth={tool === 'shape-arrow' ? px(8) : 0} />;
            const x = Math.min(a0.x, a1.x), y = Math.min(a0.y, a1.y), w = Math.abs(a1.x - a0.x), h = Math.abs(a1.y - a0.y);
            return (
              <Group>
                {tool === 'shape-ellipse' ? <Line points={Array.from({ length: 49 }, (_, k) => [x + w / 2 + (w / 2) * Math.cos((k / 48) * Math.PI * 2), y + h / 2 + (h / 2) * Math.sin((k / 48) * Math.PI * 2)]).flat()} stroke={SEL} strokeWidth={1.5} strokeScaleEnabled={false} dash={[6, 3]} /> : <Rect x={x} y={y} width={w} height={h} stroke={SEL} strokeWidth={1.5} strokeScaleEnabled={false} dash={[6, 3]} />}
                <Text x={x} y={y - px(18)} text={`${fmt(w, 2)} × ${fmt(h, 2)} m`} fontSize={px(12)} fill={SEL} fontStyle="600" />
              </Group>
            );
          })()}
          {drag?.mode === 'rect' && (() => {
            const x = Math.min(drag.start.x, drag.cur.x), y = Math.min(drag.start.y, drag.cur.y);
            const w = Math.abs(drag.cur.x - drag.start.x), h = Math.abs(drag.cur.y - drag.start.y);
            return (
              <Group>
                <Rect x={x} y={y} width={w} height={h} fill="#4dabf733" stroke={SEL} strokeWidth={1.5} strokeScaleEnabled={false} dash={[6, 3]} />
                <Text x={x} y={y - px(18)} text={`${fmt(w, 2)} × ${fmt(h, 2)} m = ${fmt(w * h, 2)} m²`} fontSize={px(12)} fill={SEL} fontStyle="600" />
              </Group>
            );
          })()}
          {drag?.mode === 'wall' && <Line points={[drag.start.x, drag.start.y, drag.cur.x, drag.cur.y]} stroke="#495057" strokeWidth={0.15} />}
          {(drag?.mode === 'measure' || measure) && (() => {
            const a = drag?.mode === 'measure' ? drag.start : measure!.a;
            const c = drag?.mode === 'measure' ? drag.cur : measure!.b;
            const d = dist(a, c);
            return (
              <Group>
                <Line points={[a.x, a.y, c.x, c.y]} stroke="#e8590c" strokeWidth={2} strokeScaleEnabled={false} />
                <Line points={[a.x, a.y, c.x, a.y, c.x, c.y]} stroke="#e8590c" strokeWidth={1} dash={[4, 3]} strokeScaleEnabled={false} opacity={0.6} />
                <Circle x={a.x} y={a.y} radius={px(4)} fill="#e8590c" />
                <Circle x={c.x} y={c.y} radius={px(4)} fill="#e8590c" />
                <Group x={c.x + px(10)} y={c.y + px(10)}>
                  <Rect width={px(150)} height={px(48)} fill="#fff" stroke="#e8590c" strokeWidth={1} strokeScaleEnabled={false} cornerRadius={px(4)} />
                  <Text x={px(8)} y={px(6)} text={`${fmt(d, 2)} m\nΔx ${fmt(Math.abs(c.x - a.x), 2)} m · Δy ${fmt(Math.abs(c.y - a.y), 2)} m`} fontSize={px(11)} lineHeight={1.4} fill="#212529" />
                </Group>
              </Group>
            );
          })()}
          {poly.length > 0 && (
            <Group>
              <Line points={[...poly.flatMap((q) => [q.x, q.y]), ...(hover ? [hover.x, hover.y] : [])]} stroke={SEL} strokeWidth={2} strokeScaleEnabled={false} fill="#4dabf722" closed={false} />
              {poly.map((q, i) => (
                <Circle key={i} x={q.x} y={q.y} radius={px(i === 0 ? 6 : 4)} fill={i === 0 ? '#fff' : SEL} stroke={SEL} strokeWidth={2} strokeScaleEnabled={false} />
              ))}
              <Text x={poly[0].x} y={poly[0].y - px(20)} text={`${poly.length} points · ${fmt(polygonArea(hover ? [...poly, hover] : poly), 2)} m² · Enter / double-click / click first point to finish`} fontSize={px(11)} fill={SEL} />
            </Group>
          )}
          {hover && tool !== 'select' && tool !== 'pan' && <Circle x={hover.x} y={hover.y} radius={px(3)} fill="#e8590c" />}
        </Layer>
      </Stage>}

      {/* HUD */}
      <div className="absolute left-3 bottom-3 flex gap-2 items-center text-[11px] no-print">
        <span className="chip num">
          {hover ? `${fmt(hover.x, 1)} m across, ${fmt(hover.y, 1)} m down` : 'Scroll to zoom'}
        </span>
        <button className="btn btn-sm" onClick={fit} title="Fit building to view (F)">Fit</button>
        <ScaleBar scale={view.scale} />
      </div>
      {tool !== 'select' && tool !== 'pan' && (
        <div className="absolute left-1/2 -translate-x-1/2 top-[52px] float text-[12px] px-3 py-1.5 no-print max-w-[min(420px,calc(100%-120px))] text-center" style={{ borderRadius: 8 }}>
          {tool === 'rect-zone' && 'Drag to draw a rectangular zone (snaps to grid).'}
          {tool === 'poly-zone' && 'Click to place points; Enter or double-click to close the zone.'}
          {tool === 'outline' && 'Click to draw the building outline; Enter to finish. Replaces the current outline.'}
          {tool === 'wall' && 'Drag to draw an interior wall.'}
          {tool === 'measure' && 'Drag to measure a distance. Esc clears.'}
          {tool === 'note' && 'Click to pin a note (attached to the current selection if any).'}
          {(tool === 'shape-rect' || tool === 'shape-ellipse') && 'Drag to draw. Shapes are decoration and never count as floor space.'}
          {tool === 'shape-polygon' && 'Click to place corners; Enter or double-click to finish.'}
          {(tool === 'shape-line' || tool === 'shape-arrow') && 'Drag from start to end.'}
          {tool === 'shape-text' && 'Click to place a label, or drag a box for it.'}
        </div>
      )}
    </div>
  );
}

function ScaleBar({ scale }: { scale: number }) {
  const target = 120 / scale;
  const steps = [0.5, 1, 2, 5, 10, 20, 50, 100, 200];
  const m = steps.find((s) => s >= target / 2) ?? 200;
  return (
    <span className="chip">
      <span style={{ display: 'inline-block', width: m * scale, height: 6, borderLeft: '2px solid #333', borderRight: '2px solid #333', borderBottom: '2px solid #333' }} />
      <span className="num">{m} m</span>
    </span>
  );
}

function signedOffset(outline: Pt[]) {
  // Put dimension lines outside: for clockwise polygons (in Y-down screen space) the left normal points outwards.
  let s = 0;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    s += a.x * b.y - b.x * a.y;
  }
  return s > 0 ? -1 : 1;
}

function isDark(hex: string) {
  const h = hex.replace('#', '');
  if (h.length < 6) return false;
  const r = parseInt(h.slice(0, 2), 16), gg = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
  return 0.299 * r + 0.587 * gg + 0.114 * b < 140;
}

type Handlers = { current: { onEntityDown: (ref: EntityRef, locked: boolean) => (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void; onTransformEnd: (ref: EntityRef) => (e: Konva.KonvaEventObject<Event>) => void } };

/** Text in the interface font. Konva would otherwise use Arial. */
const FONT = '"Figtree Variable", Helvetica, Arial, sans-serif';
const Text = (p: ComponentProps<typeof KText>) => <KText fontFamily={FONT} {...p} />;
let measure: CanvasRenderingContext2D | null = null;
/** Width of semibold text in pixels. */
function textWidth(t: string, size: number) {
  measure ??= document.createElement('canvas').getContext('2d')!;
  measure.font = `600 ${size}px ${FONT}`;
  return measure.measureText(t).width;
}

/** A rack from above: pallets in their positions, orange beams, blue uprights. */
function RackPlan({ i }: { i: Item }) {
  const r = i.rack!;
  return (
    <Shape listening={false} perfectDrawEnabled={false} sceneFunc={(c) => {
      const bay = i.length / r.bays, gap = r.sides === 2 ? Math.min(0.2, i.width * 0.1) : 0, d = (i.width - gap) / r.sides, slot = bay / r.palletsPerBay;
      for (let s = 0; s < r.sides; s++) {
        const y = -i.width / 2 + s * (d + gap);
        c.fillStyle = '#d3ab7a';
        for (let k = 0; k < r.bays * r.palletsPerBay; k++) c.fillRect(-i.length / 2 + k * slot + slot * 0.09, y + d * 0.09, slot * 0.82, d * 0.82);
        c.fillStyle = '#e8590c';
        c.fillRect(-i.length / 2, y, i.length, 0.09); c.fillRect(-i.length / 2, y + d - 0.09, i.length, 0.09);
        c.fillStyle = '#1553b6';
        for (let k = 0; k <= r.bays; k++) c.fillRect(-i.length / 2 + k * bay - 0.06, y, 0.12, d);
      }
    }} />
  );
}

/** Name plate that stays upright: in the middle of a rack, below anything else. */
function Tag({ i, scale }: { i: Item; scale: number }) {
  const px = (n: number) => n / scale, t = (i.rotation * Math.PI) / 180;
  const use = i.gateUse && scale > 14 ? (i.gateUse === 'both' ? ', in and out' : i.gateUse === 'inbound' ? ', in' : ', out') : '';
  const number = /\d+$/.exec(i.label ?? '')?.[0];
  const text = i.rack ? i.name : scale < 9 && number ? number : `${i.label}${use}`, size = 11, w = textWidth(text, size) + 10, h = 16;
  const upright = Math.abs(Math.sin(t)) > 0.7;
  if (i.rack && (i.length * scale < w * 1.6 || i.width * scale < 9)) return null;
  const down = i.rack ? 0 : (Math.abs(Math.sin(t)) * i.length + Math.abs(Math.cos(t)) * i.width) / 2 + px(h / 2 + 3);
  return (
    <Group x={down * Math.sin(t)} y={down * Math.cos(t)} rotation={i.rack && upright ? 0 : -i.rotation} listening={false}>
      <Rect x={-px(w / 2)} y={-px(h / 2)} width={px(w)} height={px(h)} fill="#ffffff" opacity={0.94} cornerRadius={px(5)} />
      <Text x={-px(w / 2)} y={-px(size * 0.52)} width={px(w)} align="center" text={text} fontSize={px(size)} fontStyle="600" fill="#1b1f27" wrap="none" />
    </Group>
  );
}

/**
 * One item on the plan. Memoised on the item's values (items are flat records), so moving or editing a
 * few objects does not re-render hundreds of others in a large bulk arrangement.
 */
const ItemShape = memo(function ItemShape({ i, sel, scale, labels, h }: { i: Item; sel: boolean; scale: number; labels: boolean; h: Handlers }) {
  const px = (n: number) => n / scale;
  const onWall = catalogEntry(i.type)?.onWall;
  const route = catalogEntry(i.type)?.route;
  const showText = labels && !i.rack && Math.min(i.length, i.width) * scale > 22;
  const ref: EntityRef = { kind: 'item', id: i.id };
  if (route) {
    return (
      <Group
        id={`n-${i.id}`}
        x={i.x}
        y={i.y}
        rotation={i.rotation}
        onMouseDown={(e) => h.current.onEntityDown(ref, i.locked)(e)}
        onTouchStart={(e) => h.current.onEntityDown(ref, i.locked)(e)}
        onTransformEnd={(e) => h.current.onTransformEnd(ref)(e)}
      >
        {routeMarks(route, i.length, i.width).map((m, k) =>
          m.kind === 'rect' ? (
            <Rect key={k} x={m.x - m.w / 2} y={m.y - m.h / 2} width={m.w} height={m.h} fill={m.color} perfectDrawEnabled={false} listening={k === 0} />
          ) : m.kind === 'poly' ? (
            <Line key={k} points={m.pts.flatMap((q) => [q.x, q.y])} closed fill={m.color} perfectDrawEnabled={false} listening={k === 0} />
          ) : (
            <Group key={k} listening={false}>
              {lineSegments(m.pts, m.dash).map(([a, b], j) => <Line key={j} points={[a.x, a.y, b.x, b.y]} stroke={m.color} strokeWidth={m.width} />)}
            </Group>
          ),
        )}
        {sel && <Rect x={-i.length / 2} y={-i.width / 2} width={i.length} height={i.width} stroke={SEL} strokeWidth={2} strokeScaleEnabled={false} listening={false} />}
        {i.locked && <Text text="🔒" fontSize={px(10)} x={-i.length / 2 + px(2)} y={-i.width / 2 + px(2)} listening={false} />}
      </Group>
    );
  }
  return (
    <Group
      id={`n-${i.id}`}
      x={i.x}
      y={i.y}
      rotation={i.rotation}
      onMouseDown={(e) => h.current.onEntityDown(ref, i.locked)(e)}
      onTouchStart={(e) => h.current.onEntityDown(ref, i.locked)(e)}
      onTransformEnd={(e) => h.current.onTransformEnd(ref)(e)}
    >
      <Rect
        x={-i.length / 2}
        y={-i.width / 2}
        width={i.length}
        height={i.width}
        fill={onWall ? '#ffffff' : i.rack ? '#f4f6fa' : i.color}
        opacity={onWall ? 1 : 0.9}
        perfectDrawEnabled={false}
        stroke={sel ? SEL : onWall ? i.color : '#343a40'}
        strokeWidth={sel ? 2 : onWall ? 3 : 0.8}
        strokeScaleEnabled={false}
        cornerRadius={Math.min(i.length, i.width) * 0.06}
        dash={i.dimSource === 'unconfirmed' && !onWall ? [5, 2] : undefined}
      />
      {i.rack && <RackPlan i={i} />}
      {i.quantity > 1 && <Text text={`×${i.quantity}`} fontSize={px(10)} fill="#fff" x={i.length / 2 - px(22)} y={-i.width / 2 + px(2)} />}
      {showText && (
        <Text text={i.name} fontSize={Math.min(px(11), i.width / 3)} fill={isDark(i.color) ? '#fff' : '#212529'} width={i.length} offsetX={i.length / 2} offsetY={Math.min(px(11), i.width / 3) / 2} align="center" wrap="none" ellipsis listening={false} />
      )}
      {labels && (i.rack || i.label) && <Tag i={i} scale={scale} />}
      {i.locked && <Text text="🔒" fontSize={px(10)} x={-i.length / 2 + px(2)} y={-i.width / 2 + px(2)} listening={false} />}
    </Group>
  );
}, (a, b) => a.sel === b.sel && a.scale === b.scale && a.labels === b.labels && a.h === b.h && sameItem(a.i, b.i));

function sameItem(a: Item, b: Item) {
  if (a === b) return true;
  for (const k in a) if ((a as unknown as Record<string, unknown>)[k] !== (b as unknown as Record<string, unknown>)[k]) return false;
  return Object.keys(a).length === Object.keys(b).length;
}
