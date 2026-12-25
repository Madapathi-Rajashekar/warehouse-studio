'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { create } from 'zustand';
import type { Item, Project, Pt } from '@/lib/model/types';
import { bounds, pointInPolygon, polygonArea } from '@/lib/geometry/polygon';
import { processFlow, type FlowStep } from '@/lib/model/flow';
import { roadSegments, vehiclePose, vehicleRoute, yardRect } from '@/lib/model/drive';
import { useStore } from '@/store/project';
import { newItem } from '@/lib/model/factory';
import { ItemModel, mat } from './models';
import { nearestWall } from './Annotations3D';

/**
 * Illustrative animation for the 3D view: staff at workstations, staff walking the goods flow,
 * vehicles docking, two parked cars and a guided tour. None of it is stored in the project or counted in
 * any figure; it shows how the layout could be used, not a simulation of real throughput.
 */

const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const ease = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));

// Workstations that are staffed while the site is working.
const STAFFED = new Set(['packing-bench', 'receiving-desk', 'qc-station', 'returns-bench', 'vas-bench', 'office-desk']);
export const DRIVING = new Set(['truck', 'semi', 'van']);
export const SHUTTLING = new Set(['forklift', 'reach-truck', 'pallet-truck']);

const VESTS = ['#ff7a1a', '#d9e021', '#ff7a1a', '#d9e021', '#ff7a1a'];
const SKIN = ['#e0b08c', '#8d5a3c', '#c68e66', '#5f3d2a', '#f0c8a6'];
const HAIR = ['#2a211c', '#17120f', '#6b4a2f', '#3a2b22'];
const legGeo = new THREE.CapsuleGeometry(0.085, 0.66, 4, 10);
const armGeo = new THREE.CapsuleGeometry(0.055, 0.48, 4, 10);
const bodyGeo = new THREE.CapsuleGeometry(0.19, 0.3, 6, 16).scale(1.08, 1, 0.72);
const vestGeo = new THREE.CylinderGeometry(0.215, 0.225, 0.46, 18, 1, true).scale(1.06, 1, 0.76);
const stripeGeo = new THREE.CylinderGeometry(0.229, 0.229, 0.05, 18, 1, true).scale(1.06, 1, 0.77);
const headGeo = new THREE.SphereGeometry(0.115, 16, 12).scale(0.92, 1.14, 1);
const hairGeo = new THREE.SphereGeometry(0.124, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.46).scale(0.95, 1.1, 1.02);
const shoeGeo = new THREE.BoxGeometry(0.11, 0.08, 0.26).translate(0, -0.79, 0.04);

type PersonRef = { root: THREE.Group; legL: THREE.Mesh; legR: THREE.Mesh; armL: THREE.Mesh; armR: THREE.Mesh };

function Person({ n, register }: { n: number; register: (p: PersonRef) => void }) {
  const root = useRef<THREE.Group>(null);
  const legL = useRef<THREE.Mesh>(null), legR = useRef<THREE.Mesh>(null), armL = useRef<THREE.Mesh>(null), armR = useRef<THREE.Mesh>(null);
  useEffect(() => {
    if (root.current && legL.current && legR.current && armL.current && armR.current) register({ root: root.current, legL: legL.current, legR: legR.current, armL: armL.current, armR: armR.current });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group ref={root}>
      {/* Legs and arms pivot at the hip and shoulder: the geometry hangs below its origin. */}
      <mesh ref={legL} geometry={legGeo} material={mat('#28303c')} position={[-0.1, 0.84, 0]} castShadow><mesh geometry={shoeGeo} material={mat('#17191c')} /></mesh>
      <mesh ref={legR} geometry={legGeo} material={mat('#28303c')} position={[0.1, 0.84, 0]} castShadow><mesh geometry={shoeGeo} material={mat('#17191c')} /></mesh>
      <mesh geometry={bodyGeo} material={mat('#3b4a5e')} position={[0, 1.14, 0]} castShadow />
      <mesh geometry={vestGeo} material={vest(n)} position={[0, 1.14, 0]} castShadow />
      <mesh geometry={stripeGeo} material={mat('#eef1f3', { rough: 0.3 })} position={[0, 1.04, 0]} />
      <mesh ref={armL} geometry={armGeo} material={mat('#3b4a5e')} position={[-0.27, 1.38, 0]} castShadow />
      <mesh ref={armR} geometry={armGeo} material={mat('#3b4a5e')} position={[0.27, 1.38, 0]} castShadow />
      <mesh geometry={headGeo} material={mat(SKIN[n % SKIN.length], { rough: 0.7 })} position={[0, 1.6, 0]} castShadow />
      <mesh geometry={hairGeo} material={mat(HAIR[n % HAIR.length], { rough: 0.95 })} position={[0, 1.61, -0.008]} />
    </group>
  );
}
// Shift limb geometry so the pivot sits at the top (hip / shoulder).
legGeo.translate(0, -0.4, 0);
armGeo.translate(0, -0.27, 0);
const vests = new Map<string, THREE.Material>();
const vest = (n: number) => {
  const c = VESTS[n % VESTS.length];
  if (!vests.has(c)) vests.set(c, new THREE.MeshStandardMaterial({ color: c, roughness: 0.75, side: THREE.DoubleSide }));
  return vests.get(c)!;
};

type Worker = { kind: 'station'; at: Pt; face: number; phase: number } | { kind: 'walker'; route: Pt[]; phase: number; speed: number };

/** Staff at every staffed workstation, plus a few walking the goods flow between zones. */
export function People({ project }: { project: Project }) {
  const workers = useMemo<Worker[]>(() => {
    const out: Worker[] = [];
    for (const it of project.items) {
      if (!STAFFED.has(it.type) || out.length >= 120) continue;
      // Stand at the long front edge, facing the item.
      const r = (it.rotation * Math.PI) / 180;
      const d = it.width / 2 + 0.45;
      const at = { x: it.x - Math.sin(r) * d, y: it.y + Math.cos(r) * d };
      out.push({ kind: 'station', at, face: r + Math.PI, phase: (hash(it.id) % 1000) / 159 });
    }
    // Walkers keep out of the rack aisles, where lift trucks work.
    const route = processFlow(project).flatMap((s) => (s.at && s.key !== 'storage' ? [s.at] : []));
    if (route.length >= 2) {
      const n = Math.min(6, route.length);
      for (let k = 0; k < n; k++) out.push({ kind: 'walker', route, phase: (k / n) * route.length, speed: 1.1 + (k % 3) * 0.15 });
    }
    return out;
  }, [project.items, project.zones]); // eslint-disable-line react-hooks/exhaustive-deps

  const refs = useRef<PersonRef[]>([]);
  const still = reducedMotion();
  useFrame(({ clock }) => {
    const t = still ? 0 : clock.elapsedTime;
    workers.forEach((w, i) => {
      const p = refs.current[i];
      if (!p) return;
      if (w.kind === 'station') {
        p.root.position.set(w.at.x, 0, w.at.y);
        p.root.rotation.y = -w.face + Math.sin(t * 0.7 + w.phase) * 0.25;
        const work = Math.sin(t * 3 + w.phase);
        p.armL.rotation.x = -0.9 + work * 0.35;
        p.armR.rotation.x = -0.9 - work * 0.35;
        p.legL.rotation.x = p.legR.rotation.x = 0;
        p.root.position.y = Math.abs(Math.sin(t * 1.5 + w.phase)) * 0.015;
      } else {
        // Walk segment by segment with a short stop at each zone.
        const seg = walkerPose(w.route, t * 0.18 * w.speed + w.phase);
        p.root.position.set(seg.p.x, 0, seg.p.y);
        p.root.rotation.y = -seg.heading + Math.PI / 2;
        const swing = seg.moving ? Math.sin(t * 7 * w.speed) * 0.55 : 0;
        p.legL.rotation.x = swing;
        p.legR.rotation.x = -swing;
        p.armL.rotation.x = -swing * 0.8;
        p.armR.rotation.x = swing * 0.8;
      }
    });
  });
  return (
    <group>
      {workers.map((_, i) => (
        <Person key={i} n={i} register={(p) => (refs.current[i] = p)} />
      ))}
    </group>
  );
}

/** Position along a closed route; u counts segments (fraction = progress). Each segment ends with a pause. */
function walkerPose(route: Pt[], u: number) {
  const n = route.length;
  const k = ((Math.floor(u) % n) + n) % n;
  const f = u - Math.floor(u);
  const a = route[k], b = route[(k + 1) % n];
  const move = Math.min(1, f / 0.8); // last 20 % of each segment: standing at the zone
  const s = ease(move);
  return { p: { x: a.x + (b.x - a.x) * s, y: a.y + (b.y - a.y) * s }, heading: Math.atan2(b.y - a.y, b.x - a.x), moving: f < 0.8 };
}


/**
 * Wraps a placed vehicle so it drives: trucks come in along the placed roads, reverse onto their dock,
 * wait and drive off again (never across the grass); forklifts shuttle back and forth. The pose is worked
 * out in plan coordinates and converted into the item's own frame, so the wrapper follows its rotation.
 */
export function Driving({ item, children }: { item: Item; children: React.ReactNode }) {
  const g = useRef<THREE.Group>(null);
  const phase = (hash(item.id) % 1000) / 1000;
  const still = reducedMotion();
  const items = useStore((s) => s.project.items);
  const outline = useStore((s) => s.project.building.outline);
  const route = useMemo(
    () => (DRIVING.has(item.type) ? vehicleRoute(item, roadSegments(items), yardRect(outline)) : undefined),
    [item, items, outline],
  );
  useFrame(({ clock }) => {
    if (!g.current) return;
    if (still || (!route && !SHUTTLING.has(item.type))) {
      g.current.position.set(0, 0, 0);
      g.current.rotation.y = 0;
      g.current.visible = true;
      return;
    }
    const t = clock.elapsedTime;
    if (!route) {
      g.current.position.x = Math.sin(t * 0.45 + phase * 6) * 3;
      g.current.visible = true;
      return;
    }
    const pose = vehiclePose(route, t + phase * 60);
    const r = (item.rotation * Math.PI) / 180;
    const dx = pose.p.x - item.x, dy = pose.p.y - item.y;
    g.current.position.set(dx * Math.cos(r) + dy * Math.sin(r), 0, -dx * Math.sin(r) + dy * Math.cos(r));
    g.current.rotation.y = -(pose.heading - r);
    g.current.visible = pose.visible;
  });
  return <group ref={g}>{children}</group>;
}

/** Two cars parked in the yard in front of the building (decoration). */
export function ParkedCars({ outline, yard }: { outline: Pt[]; yard: number }) {
  const cars = useMemo(() => {
    const b = bounds(outline);
    const z = b.maxY + yard * 0.75;
    return [
      { ...newItem('car', { x: b.minX + 6, y: z }), id: 'deco-car-1', rotation: 90, color: '#c7ccd3' },
      { ...newItem('car', { x: b.minX + 9.2, y: z }), id: 'deco-car-2', rotation: 90, color: '#2f4f73' },
    ];
  }, [outline, yard]);
  return (
    <group>
      {cars.map((c) => (
        <group key={c.id} position={[c.x, 0, c.y]} rotation={[0, -(c.rotation * Math.PI) / 180, 0]}>
          <ItemModel item={c} />
        </group>
      ))}
    </group>
  );
}

// ---------------------------------------------------------------- Guided tour

type Stop = { pos: THREE.Vector3; look: THREE.Vector3; caption: string; sub?: string; hold: number };

export const useTour = create<{
  status: 'off' | 'playing' | 'paused';
  caption: string;
  sub: string;
  progress: number;
  /** A video of the tour is being recorded. */
  recording: boolean;
  /** The last tour was stopped by the viewer rather than reaching its end. */
  cancelled: boolean;
  play: () => void;
  pause: () => void;
  stop: () => void;
}>((set, get) => ({
  status: 'off',
  caption: '',
  sub: '',
  progress: 0,
  recording: false,
  cancelled: false,
  play: () => set({ status: 'playing', cancelled: false }),
  pause: () => set({ status: get().status === 'playing' ? 'paused' : 'playing' }),
  stop: () => set({ status: 'off', caption: '', sub: '', progress: 0, cancelled: true }),
}));

/** Camera route: outside the front door, through it, then each step of the goods flow in order, ending above the site. */
export function tourStops(p: Project): Stop[] {
  const o = p.building.outline;
  const b = bounds(o);
  const centre = new THREE.Vector3((b.minX + b.maxX) / 2, 0, (b.minY + b.maxY) / 2);
  const door = frontDoor(p);
  const eye = 1.7, fly = Math.min(5, p.building.clearHeight * 0.6);
  const stops: Stop[] = [];
  const D = new THREE.Vector3(door.p.x, eye, door.p.y);
  const N = new THREE.Vector3(door.n.x, 0, door.n.y);
  // Open wide on the whole site, looking towards the yard where the vehicles move.
  const span = Math.max(b.width, b.height);
  const vehicles = p.items.filter((i) => DRIVING.has(i.type));
  const yardDir = new THREE.Vector3(1, 0, 1);
  if (vehicles.length) {
    const vx = vehicles.reduce((a, i) => a + i.x, 0) / vehicles.length, vz = vehicles.reduce((a, i) => a + i.y, 0) / vehicles.length;
    yardDir.set(vx - centre.x, 0, vz - centre.z);
    if (yardDir.lengthSq() < 1e-6) yardDir.set(1, 0, 1);
  }
  yardDir.normalize();
  const side = new THREE.Vector3(-yardDir.z, 0, yardDir.x);
  const wideLook = centre.clone().addScaledVector(yardDir, span * 0.25);
  stops.push({ pos: centre.clone().addScaledVector(yardDir, span * 0.95).addScaledVector(side, span * 0.45).setY(span * 0.42), look: wideLook, caption: 'Site overview', sub: vehicles.length ? `${p.name}, trucks arriving and leaving` : p.name, hold: 4.5 });
  // Then the logo on the outside wall (the one nearest the front door), if one is placed.
  const logos = p.annotations.filter((a) => a.kind === 'logo' && a.placement === 'wall');
  const logo = logos.sort((a, b) => Math.hypot(a.x - door.p.x, a.y - door.p.y) - Math.hypot(b.x - door.p.x, b.y - door.p.y))[0];
  const w = logo && nearestWall({ x: logo.x, y: logo.y }, o);
  if (logo && w) {
    const mid = new THREE.Vector3(w.p.x, (logo.elevation ?? 3) + logo.height / 2, w.p.y);
    const back = Math.max(14, Math.max(logo.width, logo.height) * 2.4);
    // Straight on, slightly below the logo's centre, as you would see it walking up to the building.
    stops.push({ pos: mid.clone().add(new THREE.Vector3(w.n.x * back, 0, w.n.y * back)).setY(Math.max(eye + 1, mid.y - 2)), look: mid, caption: 'Arriving at the building', sub: p.name, hold: 2.8 });
  }
  stops.push({ pos: D.clone().addScaledVector(N, 14).setY(eye + 0.6), look: D.clone(), caption: 'Front door', sub: door.label, hold: 1.6 });
  stops.push({ pos: D.clone().addScaledVector(N, 1.2), look: D.clone().addScaledVector(N, -8), caption: 'Entering the building', hold: 0.6 });
  const inside = D.clone().addScaledVector(N, -4).setY(fly);
  stops.push({ pos: inside, look: centre.clone().setY(0.5), caption: 'Inside', sub: `${Math.round(polygonArea(o)).toLocaleString('en-GB')} m² floor, ${p.building.clearHeight} m clear height`, hold: 1.4 });
  let prev = inside.clone();
  let prevLook = centre.clone().setY(0.5);
  const steps = processFlow(p, door.p);
  steps.forEach((st: FlowStep, k) => {
    const caption = `${k + 1}. ${st.caption}`;
    if (!st.at || !st.area) {
      // Keep the process order visible even where the layout has no place for a step yet.
      stops.push({ pos: prev.clone(), look: prevLook.clone(), caption, sub: 'Not in this layout yet: draw its zone or place its equipment', hold: 1.6 });
      return;
    }
    const C = new THREE.Vector3(st.at.x, 0.4, st.at.y);
    const area = polygonArea(st.area);
    // Three-quarter view from the side we arrive on: far enough back to see the whole area, high enough
    // to look over equipment, below the roof, and pulled in until it is inside the walls.
    const dist = Math.min(30, Math.max(9, Math.sqrt(area) * 1.1 + 5));
    const height = Math.min(p.building.clearHeight - 0.6, Math.max(4, dist * 0.6));
    const away = new THREE.Vector3(prev.x - C.x, 0, prev.z - C.z);
    if (away.lengthSq() < 1e-6) away.set(centre.x - C.x, 0, centre.z - C.z);
    if (away.lengthSq() < 1e-6) away.set(1, 0, 1);
    away.normalize();
    let r = dist * 0.8;
    const inner = (x: number, z: number) => pointInPolygon({ x, y: z }, o) && [[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, b]) => pointInPolygon({ x: x + a, y: z + b }, o));
    while (r > 2 && !inner(C.x + away.x * r, C.z + away.z * r)) r -= 0.5;
    const pos = new THREE.Vector3(C.x + away.x * r, height, C.z + away.z * r);
    const src = st.source?.kind === 'zone' ? (st.source.zone.name !== st.caption ? `${st.source.zone.name}, ` : '') + `${Math.round(area).toLocaleString('en-GB')} m²` : `${st.objects} × equipment, no zone drawn`;
    const objects = st.source?.kind === 'zone' && st.objects ? `, ${st.objects} object${st.objects > 1 ? 's' : ''}` : '';
    stops.push({ pos, look: C, caption, sub: src + objects, hold: 2.2 });
    prev = pos;
    prevLook = C;
  });
  stops.push({ pos: centre.clone().add(new THREE.Vector3(span * 0.55, span * 0.75, span * 0.7)), look: centre.clone(), caption: 'Whole site', sub: p.name, hold: 2 });
  return stops;
}

/** First door on the outer wall (personnel door preferred), with its outward normal. */
function frontDoor(p: Project): { p: Pt; n: Pt; label: string } {
  const o = p.building.outline;
  const edges = o.map((a, i) => ({ a, b: o[(i + 1) % o.length] }));
  let area = 0;
  for (const e of edges) area += e.a.x * e.b.y - e.b.x * e.a.y;
  const sign = area > 0 ? 1 : -1;
  const onWall = (pt: Pt) => {
    let best: { d: number; n: Pt; q: Pt } | null = null;
    for (const { a, b } of edges) {
      const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
      if (!L2) continue;
      const t = Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / L2));
      const q = { x: a.x + dx * t, y: a.y + dy * t };
      const d = Math.hypot(pt.x - q.x, pt.y - q.y);
      const L = Math.sqrt(L2);
      if (!best || d < best.d) best = { d, q, n: { x: (sign * dy) / L, y: (-sign * dx) / L } };
    }
    return best;
  };
  const rank = (t: string) => (t === 'door' ? 0 : t === 'emergency-exit' ? 1 : t.startsWith('gate') ? 2 : 9);
  const doors = p.items.filter((i) => rank(i.type) < 9).sort((a, b) => rank(a.type) - rank(b.type));
  for (const d of doors) {
    const w = onWall({ x: d.x, y: d.y });
    if (w && w.d < 1) return { p: w.q, n: w.n, label: d.label ?? d.name };
  }
  // No door on the outline: use the middle of the longest wall.
  const e = edges.reduce((m, x) => (Math.hypot(x.b.x - x.a.x, x.b.y - x.a.y) > Math.hypot(m.b.x - m.a.x, m.b.y - m.a.y) ? x : m), edges[0]);
  const mid = { x: (e.a.x + e.b.x) / 2, y: (e.a.y + e.b.y) / 2 };
  return { p: mid, n: onWall(mid)!.n, label: 'No door placed yet: starting at the longest wall' };
}

/** Drives the camera along the tour while it plays. */
export function TourCamera({ project }: { project: Project }) {
  const status = useTour((s) => s.status);
  const { camera } = useThree();
  const controls = useThree((s) => s.controls) as unknown as OrbitControlsImpl | null;
  const stops = useMemo(() => (status === 'off' ? [] : tourStops(project)), [status === 'off', project]); // eslint-disable-line react-hooks/exhaustive-deps
  const clock = useRef(0);
  const plan = useMemo(() => {
    // Each leg: travel time from distance, then a hold at the stop.
    const legs = stops.map((s, i) => {
      const from = i ? stops[i - 1].pos : s.pos;
      const travel = i ? Math.min(7, Math.max(2.2, from.distanceTo(s.pos) / 4)) : 0.01;
      return { travel, hold: s.hold };
    });
    const total = legs.reduce((a, l) => a + l.travel + l.hold, 0);
    return { legs, total };
  }, [stops]);

  useEffect(() => {
    if (status === 'off') {
      clock.current = 0;
      if (controls) controls.enabled = true;
    } else if (controls) controls.enabled = false;
  }, [status, controls]);

  useFrame((_, dt) => {
    if (status === 'off' || !stops.length) return;
    if (status === 'playing') clock.current += Math.min(dt, 0.05);
    let t = clock.current, i = 0;
    while (i < stops.length && t > plan.legs[i].travel + plan.legs[i].hold) {
      t -= plan.legs[i].travel + plan.legs[i].hold;
      i++;
    }
    if (i >= stops.length) {
      useTour.setState({ status: 'off', caption: '', sub: '', progress: 0 });
      if (controls) {
        controls.target.copy(stops[stops.length - 1].look);
        controls.enabled = true;
      }
      return;
    }
    const s = stops[i], from = i ? stops[i - 1] : s;
    const k = ease(Math.min(1, t / plan.legs[i].travel));
    camera.position.lerpVectors(from.pos, s.pos, k);
    const look = new THREE.Vector3().lerpVectors(from.look, s.look, k);
    camera.lookAt(look);
    if (controls) {
      controls.target.copy(look);
      controls.update();
    }
    const st = useTour.getState();
    const progress = (plan.legs.slice(0, i).reduce((a, l) => a + l.travel + l.hold, 0) + t) / plan.total;
    // Name the step the camera is looking at: switch captions halfway through each move.
    const shown = k < 0.5 && i > 0 ? from : s;
    if (st.caption !== shown.caption || Math.abs(st.progress - progress) > 0.004) useTour.setState({ caption: shown.caption, sub: shown.sub ?? '', progress });
  });
  return null;
}
