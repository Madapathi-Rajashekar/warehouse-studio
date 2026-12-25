'use client';
import { useMemo } from 'react';
import * as THREE from 'three';
import type { Item } from '@/lib/model/types';
import { catalogEntry } from '@/lib/model/catalog';
import { lineSegments, routeMarks } from '@/lib/model/routes';
import { useStore } from '@/store/project';
import { Forklift, ReachTruck, RoadVehicle } from './vehicles';
import { hazard, sectional, sign } from './textures';

/**
 * Lightweight procedural 3D assets. Each model is built in item-local space:
 * length along +X, width along +Z, base at y = 0, centred on the footprint.
 * Geometries and materials are shared to keep hundreds of items cheap.
 */
export const unitBox = new THREE.BoxGeometry(1, 1, 1);
export const unitCyl = new THREE.CylinderGeometry(1, 1, 1, 12);
const matCache = new Map<string, THREE.MeshStandardMaterial>();
export function mat(color: string, opts: { opacity?: number; metal?: number; rough?: number; emissive?: string } = {}) {
  const key = `${color}|${opts.opacity ?? 1}|${opts.metal ?? 0}|${opts.rough ?? 0.8}|${opts.emissive ?? ''}`;
  let m = matCache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({
      color,
      roughness: opts.rough ?? 0.8,
      metalness: opts.metal ?? 0,
      transparent: (opts.opacity ?? 1) < 1,
      opacity: opts.opacity ?? 1,
      ...(opts.emissive ? { emissive: new THREE.Color(opts.emissive), emissiveIntensity: 0.6 } : {}),
    });
    matCache.set(key, m);
  }
  return m;
}

type V3 = [number, number, number];
/** Box from centre + size. */
export function B({ p, s, c, o, r }: { p: V3; s: V3; c: string; o?: number; r?: number }) {
  return <mesh geometry={unitBox} material={mat(c, { opacity: o })} position={p} scale={s} rotation={r ? [0, r, 0] : undefined} castShadow receiveShadow />;
}
/** Vertical cylinder from base centre. */
function C({ p, r, h, c }: { p: V3; r: number; h: number; c: string }) {
  return <mesh geometry={unitCyl} material={mat(c, { metal: 0.3, rough: 0.5 })} position={[p[0], p[1] + h / 2, p[2]]} scale={[r, h, r]} castShadow />;
}

const STEEL = '#7c8791';
const DARK = '#343a40';
const WOOD = '#c8a27a';
const BOX = '#c9a26b';
export function ItemModel({ item }: { item: Item }) {
  const e = catalogEntry(item.type);
  const L = item.length, W = item.width, H = item.height;
  const c = item.color;
  const hl = L / 2, hw = W / 2;
  switch (e?.model ?? 'box') {
    case 'route':
      return <RouteModel kind={e!.route!} L={L} W={W} />;
    case 'wall':
      return <B p={[0, H / 2, 0]} s={[L, H, W]} c={c} />;
    case 'partition':
      return (
        <group>
          {(() => {
            const n = Math.max(2, Math.round(L / 1.2) + 1);
            return Array.from({ length: n }, (_, i) => <B key={i} p={[-hl + (i * L) / (n - 1), H / 2, 0]} s={[0.05, H, 0.05]} c={DARK} />);
          })()}
          <B p={[0, H / 2, 0]} s={[L, H * 0.95, 0.02]} c={c} o={0.35} />
        </group>
      );
    case 'column':
      return <B p={[0, H / 2, 0]} s={[L, H, W]} c={c} />;
    case 'stairs': {
      const n = Math.max(3, Math.round(H / 0.18));
      return (
        <group>
          {Array.from({ length: n }, (_, i) => (
            <B key={i} p={[-hl + (L / n) * (i + 0.5), ((i + 1) * H) / n / 2, 0]} s={[L / n, ((i + 1) * H) / n, W]} c={c} />
          ))}
        </group>
      );
    }
    case 'mezzanine':
      return (
        <group>
          <B p={[0, H - 0.1, 0]} s={[L, 0.2, W]} c={c} />
          {[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz], i) => (
            <B key={i} p={[sx * (hl - 0.1), (H - 0.2) / 2, sz * (hw - 0.1)]} s={[0.15, H - 0.2, 0.15]} c={STEEL} />
          ))}
          <B p={[0, H + 0.55, -hw + 0.02]} s={[L, 0.05, 0.05]} c="#fab005" />
          <B p={[0, H + 0.55, hw - 0.02]} s={[L, 0.05, 0.05]} c="#fab005" />
          <B p={[hl - 0.02, H + 0.55, 0]} s={[0.05, 0.05, W]} c="#fab005" />
        </group>
      );
    case 'bench':
      return <Bench L={L} W={W} H={H} c={c} />;
    case 'qc':
      return (
        <group>
          <B p={[0, 0.01, 0]} s={[L * 0.96, 0.02, W * 0.96]} c={c} o={0.3} />
          <group position={[0, 0, -hw + 0.45]}>
            <Bench L={Math.min(1.6, L * 0.6)} W={0.7} H={0.9} c="#dee2e6" />
            <B p={[0, 1.15, -0.2]} s={[0.55, 0.35, 0.03]} c={DARK} />
            <B p={[0, 0.95, 0.05]} s={[0.4, 0.02, 0.15]} c="#495057" />
          </group>
          <C p={[0, 0, 0.6]} r={0.035} h={1.2} c={DARK} />
          <B p={[0, 0.02, 0.6]} s={[0.6, 0.04, 0.6]} c={DARK} />
        </group>
      );
    case 'shelf':
    case 'mobileShelf': {
      const levels = Math.max(3, Math.round(H / 0.45));
      const palette = ['#74c0fc', '#ffa94d', '#8ce99a', BOX, '#b197fc'];
      return (
        <group position={[0, e?.model === 'mobileShelf' ? 0.12 : 0, 0]}>
          {[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz], i) => <B key={i} p={[sx * (hl - 0.02), H / 2, sz * (hw - 0.02)]} s={[0.04, H, 0.04]} c={STEEL} />)}
          {Array.from({ length: levels }, (_, i) => {
            const y = 0.1 + (i * (H - 0.15)) / (levels - 1);
            return (
              <group key={i}>
                <B p={[0, y, 0]} s={[L, 0.03, W]} c={c} />
                {i < levels - 1 && [-0.3, 0.05, 0.35].map((f, j) => <B key={j} p={[f * L, y + 0.13, 0]} s={[L * 0.25, 0.22, W * 0.8]} c={palette[(i + j) % palette.length]} />)}
              </group>
            );
          })}
          {e?.model === 'mobileShelf' && [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz], i) => <B key={`w${i}`} p={[sx * (hl - 0.08), -0.06, sz * (hw - 0.08)]} s={[0.1, 0.12, 0.05]} c={DARK} />)}
        </group>
      );
    }
    case 'packing':
      return (
        <group>
          <Bench L={L} W={W} H={H} c="#5d6b7a" />
          <B p={[0, H + 0.55, -hw + 0.05]} s={[L, 0.04, 0.3]} c="#ced4da" />
          {[-1, 1].map((k) => <B key={k} p={[k * (hl - 0.05), H + 0.35, -hw + 0.05]} s={[0.05, 0.8, 0.05]} c="#5d6b7a" />)}
          {[-0.36, -0.2, -0.04].map((f, k) => <B key={f} p={[f * L, H + 0.68, -hw + 0.08]} s={[0.3, 0.22, 0.24]} c={k % 2 ? '#c9a26b' : '#b8915f'} />)}
          <mesh position={[-L * 0.12, H + 0.16, 0.08]} scale={[0.5, 0.32, 0.36]} castShadow><boxGeometry /><meshStandardMaterial color="#c9a26b" roughness={0.9} /></mesh>
          <B p={[-L * 0.12, H + 0.33, 0.3]} s={[0.5, 0.01, 0.14]} c="#b8915f" />
          <B p={[L * 0.28, H + 0.36, -hw + 0.12]} s={[0.46, 0.3, 0.03]} c={DARK} /><B p={[L * 0.28, H + 0.1, -hw + 0.14]} s={[0.05, 0.24, 0.05]} c={DARK} />
          <B p={[L * 0.42, H + 0.09, 0.05]} s={[0.2, 0.18, 0.26]} c="#e9ecef" />
          <mesh geometry={unitCyl} material={mat('#e8d3a8')} position={[L * 0.1, H + 0.05, 0.2]} scale={[0.07, 0.1, 0.07]} castShadow />
        </group>
      );
    case 'desk':
      return (
        <group>
          <Bench L={L} W={W} H={H} c={c} plain />
          <B p={[0, H + 0.22, -hw + 0.15]} s={[Math.min(0.6, L * 0.4), 0.36, 0.03]} c={DARK} />
          <B p={[0, H + 0.01, 0]} s={[0.45, 0.02, 0.15]} c="#495057" />
          <B p={[0, 0.45, hw + 0.35]} s={[0.5, 0.08, 0.5]} c={DARK} />
          <B p={[0, 0.75, hw + 0.58]} s={[0.5, 0.55, 0.06]} c={DARK} />
        </group>
      );
    case 'palletRack':
    case 'floorStack':
    case 'loadedPallet':
      return null; // drawn together by Storage3D
    case 'forklift':
      return <Forklift L={L} W={W} H={H} c={c} />;
    case 'reachTruck':
      return <ReachTruck L={L} W={W} H={H} c={c} />;
    case 'truck':
    case 'semi':
    case 'van':
    case 'car':
      return <RoadVehicle kind={e!.model} L={L} W={W} H={H} c={c} />;
    case 'guard':
      return <Guard L={L} H={H} />;
    case 'cantilever':
      return (
        <group>
          {Array.from({ length: Math.max(2, Math.round(L / 1.3) + 1) }, (_, i, n = Math.max(2, Math.round(L / 1.3) + 1)) => {
            const x = -hl + 0.1 + (i * (L - 0.2)) / (n - 1);
            return (
              <group key={i}>
                <B p={[x, H / 2, 0]} s={[0.12, H, 0.18]} c={c} /><B p={[x, 0.08, 0]} s={[0.12, 0.16, W]} c={c} />
                {[0.3, 0.55, 0.8].map((f) => <B key={f} p={[x, H * f, 0]} s={[0.08, 0.09, W * 0.94]} c="#e85d0c" />)}
              </group>
            );
          })}
          {[0.3, 0.55, 0.8].flatMap((f) => [-1, 1].flatMap((sd) => [0.2, 0.36].map((o) => <mesh key={`${f}${sd}${o}`} geometry={unitCyl} material={mat('#aab2ba', { metal: 0.7, rough: 0.35 })} position={[0, H * f + 0.12, sd * W * o]} rotation={[0, 0, Math.PI / 2]} scale={[0.07, L * 0.94, 0.07]} castShadow />)))}
        </group>
      );
    case 'wrapper':
      return (
        <group>
          <mesh geometry={unitCyl} material={mat('#5d6b7a', { metal: 0.4, rough: 0.5 })} position={[-hl + W / 2, 0.05, 0]} scale={[W * 0.48, 0.1, W * 0.48]} receiveShadow castShadow />
          <B p={[-hl + W / 2, 0.17, 0]} s={[1.2, 0.14, 0.8]} c={WOOD} /><B p={[-hl + W / 2, 0.85, 0]} s={[1.12, 1.2, 0.74]} c="#e4eaf0" />
          <B p={[hl - 0.25, H / 2, 0]} s={[0.35, H, 0.45]} c={c} /><B p={[hl - 0.5, H * 0.45, 0.05]} s={[0.2, 0.55, 0.2]} c="#f4f6f8" />
          <B p={[hl - 0.25, 1.35, 0.24]} s={[0.24, 0.34, 0.04]} c={DARK} /><B p={[0, 0.03, 0]} s={[L, 0.06, 0.6]} c={DARK} />
        </group>
      );
    case 'cabinet':
      return (
        <group>
          <B p={[0, H / 2, 0]} s={[L, H, W]} c={c} />
          <B p={[0, H / 2, hw + 0.005]} s={[0.012, H * 0.9, 0.01]} c={DARK} /><B p={[0, H * 0.75, hw + 0.01]} s={[0.25, 0.22, 0.01]} c="#ffffff" />
        </group>
      );
    case 'palletTruck':
      return (
        <group>
          {[-1, 1].map((s) => <B key={s} p={[0.15, 0.06, s * 0.17]} s={[L * 0.75, 0.08, 0.16]} c={STEEL} />)}
          <B p={[-hl + 0.15, 0.3, 0]} s={[0.25, 0.5, W]} c={c} />
          <mesh geometry={unitCyl} material={mat(DARK)} position={[-hl + 0.15, 0.85, 0]} rotation={[0, 0, -0.35]} scale={[0.02, 0.8, 0.02]} />
        </group>
      );
    case 'trolley':
      return (
        <group>
          <B p={[0, 0.25, 0]} s={[L, 0.04, W]} c={c} />
          <B p={[0, 0.7, 0]} s={[L, 0.03, W]} c={c} />
          <B p={[-hl + 0.02, 0.6, 0]} s={[0.03, 0.9, W]} c={STEEL} />
          {[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz], i) => <B key={i} p={[sx * (hl - 0.06), 0.06, sz * (hw - 0.06)]} s={[0.08, 0.12, 0.04]} c={DARK} />)}
        </group>
      );
    case 'bin':
      return (
        <group>
          <B p={[0, H / 2, 0]} s={[L, H, W]} c={c} />
          <B p={[0, H + 0.03, 0]} s={[L * 1.02, 0.06, W * 1.02]} c="#1b4332" />
        </group>
      );
    case 'leveller':
      return (
        <group>
          <B p={[0, 0.03, 0]} s={[L, 0.06, W]} c={c} />
          {Array.from({ length: 6 }, (_, i) => <B key={i} p={[0, 0.065, -hw + (W / 6) * (i + 0.5)]} s={[L * 0.95, 0.01, 0.04]} c="#adb5bd" />)}
          <B p={[0, 0.07, -hw + 0.05]} s={[L, 0.02, 0.1]} c="#fab005" />
        </group>
      );
    case 'door':
      return (
        <group>
          <B p={[0, H / 2, 0]} s={[L * 0.92, H * 0.98, 0.05]} c={c} />
          <B p={[L * 0.35, H * 0.48, 0.04]} s={[0.12, 0.03, 0.04]} c="#dee2e6" />
          {item.type === 'emergency-exit' && <mesh geometry={unitBox} material={mat('#2f9e44', { emissive: '#2f9e44' })} position={[0, H + 0.2, 0.06]} scale={[0.5, 0.18, 0.02]} />}
        </group>
      );
    case 'window':
      return (
        <group position={[0, item.elevation, 0]}>
          <B p={[0, H / 2, 0]} s={[L, H, 0.03]} c={c} o={0.45} />
          <B p={[0, H / 2, 0]} s={[0.05, H, 0.06]} c="#dee2e6" />
        </group>
      );
    case 'gate':
      return <DockDoor item={item} />;
    case 'charger':
      return (
        <group>
          <Bench L={L} W={W} H={0.9} c="#ced4da" plain />
          {Array.from({ length: 4 }, (_, i) => <B key={i} p={[-hl + 0.2 + i * ((L - 0.4) / 3), 1.0, 0]} s={[0.12, 0.2, 0.25]} c={DARK} />)}
          <B p={[0, H - 0.05, -hw + 0.03]} s={[L, 0.3, 0.04]} c={c} />
          {Array.from({ length: 4 }, (_, i) => <mesh key={i} geometry={unitBox} material={mat('#69db7c', { emissive: '#40c057' })} position={[-hl + 0.2 + i * ((L - 0.4) / 3), H - 0.05, -hw + 0.06]} scale={[0.06, 0.06, 0.02]} />)}
        </group>
      );
    case 'rollCage':
      return (
        <group>
          <B p={[0, 0.15, 0]} s={[L, 0.04, W]} c={STEEL} />
          {[-1, 1].map((s) => <B key={s} p={[s * (hl - 0.02), H / 2 + 0.1, 0]} s={[0.02, H - 0.2, W]} c={c} o={0.55} />)}
          <B p={[0, H / 2 + 0.1, -hw + 0.02]} s={[L, H - 0.2, 0.02]} c={c} o={0.55} />
          <B p={[0, 0.55, 0]} s={[L * 0.8, 0.6, W * 0.7]} c={BOX} />
          {[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz], i) => <B key={i} p={[sx * (hl - 0.06), 0.06, sz * (hw - 0.06)]} s={[0.08, 0.12, 0.04]} c={DARK} />)}
        </group>
      );
    case 'conveyor': {
      const n = Math.max(3, Math.round(L / 0.12));
      return (
        <group>
          {[-1, 1].map((s) => <B key={s} p={[0, H - 0.06, s * (hw - 0.03)]} s={[L, 0.12, 0.05]} c={c} />)}
          {Array.from({ length: n }, (_, i) => <mesh key={i} geometry={unitCyl} material={mat('#adb5bd', { metal: 0.6, rough: 0.3 })} position={[-hl + (L / n) * (i + 0.5), H - 0.05, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[0.03, W - 0.1, 0.03]} />)}
          {(() => {
            const legs = Math.max(2, Math.round(L / 1.5) + 1);
            return Array.from({ length: legs }, (_, i) => [-1, 1].map((s) => <B key={`${i}${s}`} p={[-hl + 0.05 + (i * (L - 0.1)) / (legs - 1), (H - 0.1) / 2, s * (hw - 0.05)]} s={[0.05, H - 0.1, 0.05]} c={STEEL} />));
          })()}
        </group>
      );
    }
    case 'lockers': {
      const n = Math.max(1, Math.round(L / 0.3));
      return (
        <group>
          <B p={[0, H / 2, 0]} s={[L, H, W]} c={c} />
          {Array.from({ length: n }, (_, i) => (
            <group key={i}>
              <B p={[-hl + (L / n) * (i + 0.5), H / 2, hw + 0.005]} s={[L / n - 0.02, H - 0.06, 0.01]} c="#91a7ff" />
              <B p={[-hl + (L / n) * (i + 0.5) + L / n / 3, H * 0.5, hw + 0.015]} s={[0.02, 0.1, 0.01]} c={DARK} />
            </group>
          ))}
        </group>
      );
    }
    case 'extinguisher':
      return (
        <group>
          <B p={[0, 0.9, -hw + 0.02]} s={[L, 0.6, 0.04]} c="#ffffff" />
          <mesh geometry={unitCyl} material={mat(c, { rough: 0.4 })} position={[0, 0.35, 0]} scale={[0.08, 0.6, 0.08]} castShadow />
          <B p={[0, 0.72, 0]} s={[0.06, 0.1, 0.1]} c={DARK} />
          <mesh geometry={unitBox} material={mat(c, { emissive: '#e03131' })} position={[0, H - 0.05, -hw + 0.05]} scale={[0.3, 0.2, 0.02]} />
        </group>
      );
    case 'firstAid':
      return (
        <group>
          <B p={[0, 1.2, -hw + 0.1]} s={[L, 0.5, 0.2]} c={c} />
          <B p={[0, 1.2, -hw + 0.205]} s={[0.25, 0.07, 0.01]} c="#ffffff" />
          <B p={[0, 1.2, -hw + 0.205]} s={[0.07, 0.25, 0.01]} c="#ffffff" />
          <C p={[0, 0, 0]} r={0.03} h={0.9} c={STEEL} />
          <mesh geometry={unitCyl} material={mat('#ffd43b')} position={[0, 0.95, 0]} scale={[0.15, 0.06, 0.15]} />
        </group>
      );
    case 'box':
      return (
        <group>
          {[-1, 0, 1].map((s) => <B key={s} p={[0, 0.05, s * (hw - 0.05)]} s={[L, 0.1, 0.1]} c={WOOD} />)}
          <B p={[0, H - 0.01, 0]} s={[L, 0.02, W]} c={WOOD} />
        </group>
      );
    default:
      return <B p={[0, H / 2, 0]} s={[L, H, W]} c={c} />;
  }
}

function Bench({ L, W, H, c, plain }: { L: number; W: number; H: number; c: string; plain?: boolean }) {
  const hl = L / 2, hw = W / 2;
  return (
    <group>
      <B p={[0, H - 0.025, 0]} s={[L, 0.05, W]} c={plain ? c : '#ced4da'} />
      {[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz], i) => <B key={i} p={[sx * (hl - 0.04), (H - 0.05) / 2, sz * (hw - 0.04)]} s={[0.05, H - 0.05, 0.05]} c={plain ? '#495057' : c} />)}
      {!plain && <B p={[0, 0.2, 0]} s={[L - 0.1, 0.03, W - 0.1]} c={c} />}
    </group>
  );
}

/** Road and route markings as thin layers on the floor (item-local: x along length, z across width). */
function RouteModel({ kind, L, W }: { kind: NonNullable<ReturnType<typeof catalogEntry>>['route'] & string; L: number; W: number }) {
  const marks = routeMarks(kind, L, W);
  return (
    <group>
      {marks.map((m, i) => {
        // Above the zone colour layer (0.015) so roads stay visible inside zones.
        const y = 0.035 + (i ? 0.004 : 0);
        if (m.kind === 'rect') return <mesh key={i} geometry={unitBox} material={mat(m.color, { rough: 1 })} position={[m.x, y, m.y]} scale={[m.w, 0.008, m.h]} receiveShadow />;
        if (m.kind === 'poly') {
          const sh = new THREE.Shape();
          m.pts.forEach((p, k) => (k ? sh.lineTo(p.x, p.y) : sh.moveTo(p.x, p.y)));
          const g = new THREE.ShapeGeometry(sh);
          g.rotateX(Math.PI / 2);
          return <mesh key={i} geometry={g} material={routeFlat(m.color)} position={[0, y + 0.004, 0]} />;
        }
        return (
          <group key={i}>
            {lineSegments(m.pts, m.dash).map(([a, b], k) => {
              const len = Math.hypot(b.x - a.x, b.y - a.y);
              return <mesh key={k} geometry={unitBox} material={mat(m.color, { rough: 1 })} position={[(a.x + b.x) / 2, y + 0.006, (a.y + b.y) / 2]} rotation={[0, -Math.atan2(b.y - a.y, b.x - a.x), 0]} scale={[len, 0.008, m.width]} />;
            })}
          </group>
        );
      })}
    </group>
  );
}
const flatCache = new Map<string, THREE.MeshStandardMaterial>();
function routeFlat(color: string) {
  let m = flatCache.get(color);
  if (!m) flatCache.set(color, (m = new THREE.MeshStandardMaterial({ color, roughness: 1, side: THREE.DoubleSide })));
  return m;
}


/** Yellow guard rail with posts and end hoops. */
function Guard({ L, H }: { L: number; H: number }) {
  const n = Math.max(2, Math.round(L / 1.2) + 1);
  const tall = H > 0.7;
  return (
    <group>
      {Array.from({ length: n }, (_, i) => <mesh key={i} geometry={unitCyl} material={mat('#f2b705', { rough: 0.4 })} position={[-L / 2 + 0.06 + (i * (L - 0.12)) / (n - 1), H / 2, 0]} scale={[0.06, H, 0.06]} castShadow />)}
      {(tall ? [H * 0.45, H - 0.06] : [H - 0.12]).map((y) => (
        <mesh key={y} position={[0, y, 0]} castShadow><boxGeometry args={[L, tall ? 0.09 : 0.2, 0.05]} /><meshStandardMaterial map={hazard()} roughness={0.5} /></mesh>
      ))}
    </group>
  );
}

/** Sectional door in a dark dock shelter. Local -z is outside. The door is raised where the dock is in use. */
function DockDoor({ item }: { item: Item }) {
  const { length: L, height: H, label } = item;
  const dock = item.type === 'gate-bridge';
  // Open only where a truck stands at the door.
  const open = useStore((s) => s.project.items.some((v) => ['semi', 'truck', 'van'].includes(v.type) && Math.hypot(v.x - item.x, v.y - item.y) < v.length / 2 + 2.5)) ? 0.8 : 0;
  const h = H * (1 - open);
  const n = label?.match(/\d+/)?.[0];
  return (
    <group>
      <mesh position={[0, H - h / 2, 0.02]} castShadow><boxGeometry args={[L, h, 0.06]} /><meshStandardMaterial map={sectional()} roughness={0.45} /></mesh>
      {[-1, 1].map((s) => <B key={s} p={[s * (L / 2 + 0.06), H / 2, 0.12]} s={[0.1, H, 0.12]} c="#8a929b" />)}
      {[-1, 1].map((s) => <mesh key={`p${s}`} geometry={unitCyl} material={mat('#f2b705', { rough: 0.4 })} position={[s * (L / 2 + 0.35), 0.55, 0.55]} scale={[0.08, 1.1, 0.08]} castShadow />)}
      {dock && (
        <group>
          {[-1, 1].map((s) => <B key={s} p={[s * (L / 2 + 0.22), H / 2 + 0.1, -0.45]} s={[0.45, H + 0.3, 0.6]} c="#2b2f35" />)}
          <B p={[0, H + 0.32, -0.45]} s={[L + 0.9, 0.55, 0.6]} c="#2b2f35" />
          {[-1, 1].map((s) => <B key={`b${s}`} p={[s * L * 0.36, 0.35, -0.4]} s={[0.25, 0.5, 0.2]} c="#17191c" />)}
        </group>
      )}
      {n && [1, -1].map((s) => (
        <mesh key={`n${s}`} position={[0, H + (s > 0 ? 0.55 : 1.05), s * 0.24]} rotation={[0, s > 0 ? 0 : Math.PI, 0]}><planeGeometry args={[0.8, 0.8]} /><meshStandardMaterial map={sign(n)} roughness={0.5} /></mesh>
      ))}
    </group>
  );
}
