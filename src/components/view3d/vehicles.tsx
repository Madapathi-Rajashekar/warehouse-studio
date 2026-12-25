'use client';
import { useMemo } from 'react';
import * as THREE from 'three';
import { mat, B, unitCyl } from './models';
import { PALLET } from '@/lib/calc/rack';
import { cartons } from './textures';

/** Lift trucks and road vehicles, front towards local +X, base at y = 0. Bodies are side profiles pushed out to width. */
type P2 = [number, number];
const profiles = new Map<string, THREE.BufferGeometry>();
function profile(key: string, pts: P2[], width: number, bevel = 0.03) {
  let g = profiles.get(key);
  if (!g) {
    const s = new THREE.Shape();
    pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
    s.closePath();
    g = new THREE.ExtrudeGeometry(s, { depth: width - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
    g.translate(0, 0, -(width - 2 * bevel) / 2);
    profiles.set(key, g);
  }
  return g;
}
const paintMat = (c: string) => mat(c, { rough: 0.32, metal: 0.15 });
const DARK = '#2b2f35', STEEL = '#8a929b';
const glass = new THREE.MeshPhysicalMaterial({ color: '#33475a', roughness: 0.08, metalness: 0.1, clearcoat: 1 });

function Wheel({ x, z, r, w = 0.18 }: { x: number; z: number; r: number; w?: number }) {
  return (
    <group position={[x, r, z]} rotation={[Math.PI / 2, 0, 0]}>
      <mesh geometry={unitCyl} material={mat('#1f2226', { rough: 0.95 })} scale={[r, w, r]} castShadow />
      <mesh geometry={unitCyl} material={mat('#c3c9cf', { metal: 0.6, rough: 0.35 })} scale={[r * 0.56, w + 0.02, r * 0.56]} />
    </group>
  );
}
function Load({ x, y }: { x: number; y: number }) {
  return (
    <group position={[x, y, 0]}>
      <B p={[0, PALLET.height / 2, 0]} s={[0.8, PALLET.height, 1.2]} c="#c49a6c" />
      <mesh position={[0, PALLET.height + 0.5, 0]} scale={[0.76, 1, 1.12]} castShadow><boxGeometry /><meshStandardMaterial map={cartons(0)} roughness={0.9} /></mesh>
    </group>
  );
}
const Mast = ({ x, h, w }: { x: number; h: number; w: number }) => (
  <group>
    {[-1, 1].map((s) => <B key={s} p={[x, h / 2 + 0.05, s * w]} s={[0.11, h, 0.07]} c={DARK} />)}
    {[-1, 1].map((s) => <B key={`i${s}`} p={[x + 0.02, h / 2 + 0.05, s * (w - 0.08)]} s={[0.08, h, 0.05]} c={STEEL} />)}
    <B p={[x, h, 0]} s={[0.1, 0.08, w * 2]} c={DARK} />
    <B p={[x, h * 0.45, 0]} s={[0.08, 0.06, w * 2]} c={DARK} />
  </group>
);
const Forks = ({ x, y, len }: { x: number; y: number; len: number }) => (
  <group>
    <B p={[x, y + 0.28, 0]} s={[0.05, 0.42, 0.95]} c={DARK} />
    {[-1, 1].map((s) => <B key={s} p={[x + len / 2, y, s * 0.25]} s={[len, 0.045, 0.12]} c={STEEL} />)}
    {[-1, 1].map((s) => <B key={`v${s}`} p={[x + 0.03, y + 0.25, s * 0.25]} s={[0.05, 0.5, 0.12]} c={STEEL} />)}
  </group>
);

export function Forklift({ L, W, H, c }: { L: number; W: number; H: number; c: string }) {
  const k = L / 3.4;
  return (
    <group scale={[k, H / 2.2, W / 1.2]}>
      <mesh geometry={profile('cb', [[-1.68, 0.32], [-1.66, 0.95], [-1.5, 1.08], [-0.95, 1.06], [-0.85, 0.78], [-0.1, 0.72], [0.05, 0.55], [0.42, 0.5], [0.42, 0.22], [-1.5, 0.22]], 1.12, 0.05)} material={paintMat(c)} castShadow receiveShadow />
      <mesh geometry={profile('cbw', [[-1.7, 0.36], [-1.7, 0.92], [-1.55, 1.1], [-1.2, 1.09], [-1.2, 0.3], [-1.6, 0.3]], 1.16, 0.06)} material={mat('#3b4047', { rough: 0.6 })} castShadow />
      <B p={[-0.62, 0.86, 0]} s={[0.5, 0.14, 0.5]} c="#1f2226" /><B p={[-0.88, 1.15, 0]} s={[0.12, 0.5, 0.48]} c="#1f2226" />
      <B p={[-0.02, 0.98, 0]} s={[0.14, 0.45, 0.7]} c={DARK} />
      <mesh position={[-0.2, 1.18, 0]} rotation={[0, 0, 0.9]}><torusGeometry args={[0.16, 0.018, 6, 20]} /><meshStandardMaterial color="#1f2226" /></mesh>
      {[-1, 1].map((s) => <group key={s}><B p={[0.12, 1.4, s * 0.5]} s={[0.06, 1.5, 0.06]} c={DARK} /><B p={[-1.05, 1.6, s * 0.5]} s={[0.06, 1.08, 0.06]} c={DARK} /></group>)}
      {Array.from({ length: 6 }, (_, i) => <B key={i} p={[-1.02 + i * 0.22, 2.14, 0]} s={[0.05, 0.05, 1.05]} c={DARK} />)}
      <Mast x={0.55} h={2.1} w={0.36} /><Forks x={0.66} y={0.12} len={1.05} />
      <Wheel x={0.18} z={0.5} r={0.33} w={0.22} /><Wheel x={0.18} z={-0.5} r={0.33} w={0.22} /><Wheel x={-1.2} z={0.48} r={0.26} /><Wheel x={-1.2} z={-0.48} r={0.26} />
      <mesh geometry={unitCyl} material={mat('#ff8a00', { emissive: '#ff8a00' })} position={[-0.9, 2.22, 0.35]} scale={[0.05, 0.09, 0.05]} />
      <Load x={1.12} y={0.15} />
    </group>
  );
}

export function ReachTruck({ L, W, H, c }: { L: number; W: number; H: number; c: string }) {
  return (
    <group scale={[L / 2.4, H / 2.4, W / 1.25]}>
      <mesh geometry={profile('rt', [[-1.18, 0.2], [-1.18, 1.1], [-1.08, 1.24], [-0.72, 1.24], [-0.68, 0.62], [0.02, 0.56], [0.02, 0.2]], 1.2, 0.05)} material={paintMat(c)} castShadow receiveShadow />
      <B p={[-0.34, 0.72, 0.15]} s={[0.5, 0.14, 0.5]} c="#1f2226" /><B p={[-0.6, 1, 0.15]} s={[0.1, 0.55, 0.5]} c="#1f2226" />
      <B p={[-0.02, 0.95, 0]} s={[0.12, 0.6, 1.1]} c={DARK} />
      {[-1, 1].map((s) => <group key={s}><B p={[0, 1.55, s * 0.54]} s={[0.06, 1.7, 0.06]} c={DARK} /><B p={[-1.05, 1.75, s * 0.54]} s={[0.06, 1.2, 0.06]} c={DARK} /></group>)}
      {Array.from({ length: 6 }, (_, i) => <B key={i} p={[-1.03 + i * 0.205, 2.36, 0]} s={[0.05, 0.05, 1.14]} c={DARK} />)}
      <Mast x={0.22} h={2.3} w={0.34} /><Forks x={0.32} y={0.32} len={1.0} />
      {[-1, 1].map((s) => <group key={`l${s}`}><B p={[0.6, 0.17, s * 0.54]} s={[1.2, 0.14, 0.12]} c={c} /><Wheel x={1.02} z={s * 0.54} r={0.15} w={0.13} /></group>)}
      <Wheel x={-0.85} z={0.35} r={0.18} />
      <Load x={0.8} y={0.35} />
    </group>
  );
}

export function RoadVehicle({ kind, L, W, H, c }: { kind: string; L: number; W: number; H: number; c: string }) {
  const hl = L / 2, hw = W / 2;
  const cab = useMemo(() => {
    if (kind === 'car') return null;
    const l = kind === 'van' ? L * 0.34 : 2.25, h = kind === 'van' ? H * 0.96 : Math.min(3.5, H * 0.92), b = kind === 'van' ? 0.35 : 0.55;
    const pts: P2[] = kind === 'van'
      ? [[-l, b], [-l, h], [-l * 0.45, h], [-l * 0.16, h * 0.62], [0, h * 0.5], [0, b]]
      : [[-l, b], [-l, h], [-0.5, h], [-0.12, h * 0.78], [0, h * 0.42], [0, b]];
    return { l, h, b, geo: profile(`${kind}|${L}|${W}|${H}`, pts, W * 0.98, 0.06) };
  }, [kind, L, W, H]);
  if (kind === 'car' || !cab) {
    return (
      <group>
        <mesh geometry={profile(`car|${L}|${W}`, [[-hl, 0.3], [-hl, 0.82], [-hl * 0.82, 0.95], [hl * 0.35, 0.92], [hl * 0.9, 0.76], [hl, 0.6], [hl, 0.3]], W, 0.08)} material={paintMat(c)} castShadow receiveShadow />
        <mesh geometry={profile(`carg|${L}|${W}`, [[-hl * 0.78, 0.92], [-hl * 0.52, 1.4], [hl * 0.05, 1.43], [hl * 0.42, 0.92]], W * 0.86, 0.06)} material={glass} castShadow />
        {[-1, 1].flatMap((s) => [-0.6, 0.62].map((x) => <Wheel key={`${s}${x}`} x={hl * x} z={s * (hw - 0.08)} r={0.32} w={0.2} />))}
      </group>
    );
  }
  const r = kind === 'van' ? 0.35 : 0.5;
  const floor = kind === 'van' ? 0.45 : 1.15;
  const bodyL = L - cab.l - (kind === 'semi' ? 0.75 : kind === 'van' ? -0.05 : 0.15);
  const bx = -hl + bodyL / 2;
  const axles = kind === 'semi' ? [hl - 1.35, hl - 4.6, -hl + 1.9, -hl + 3.2, -hl + 4.5] : kind === 'truck' ? [hl - 1.35, -hl + 1.9, -hl + 3.2] : [hl - 1, -hl + 1.1];
  return (
    <group>
      <mesh geometry={cab.geo} material={paintMat(kind === 'van' ? c : '#1553b6')} position={[hl, 0, 0]} castShadow receiveShadow />
      {/* Windscreen and side windows */}
      {kind === 'van'
        ? <mesh material={glass} position={[hl - cab.l * 0.3, H * 0.75, 0]} rotation={[0, 0, -0.82]}><boxGeometry args={[H * 0.44, 0.04, W * 0.84]} /></mesh>
        : <mesh material={glass} position={[hl - 0.25, cab.h * 0.8, 0]} rotation={[0, 0, -1.2]}><boxGeometry args={[1.15, 0.05, W * 0.86]} /></mesh>}
      {[-1, 1].map((s) => <mesh key={s} material={glass} position={[hl - cab.l * 0.42, cab.h * 0.72, s * (hw - 0.01)]}><boxGeometry args={[cab.l * 0.36, cab.h * 0.2, 0.05]} /></mesh>)}
      <B p={[hl + 0.04, cab.b + 0.12, 0]} s={[0.12, 0.3, W * 0.94]} c={DARK} />
      {[-1, 1].map((s) => <mesh key={`h${s}`} material={mat('#fff8e0', { emissive: '#fff3c4' })} position={[hl + 0.08, cab.b + 0.38, s * hw * 0.74]}><boxGeometry args={[0.06, 0.14, 0.34]} /></mesh>)}
      {/* Cargo body */}
      <mesh position={[bx, floor + (H - floor) / 2, 0]} castShadow receiveShadow><boxGeometry args={[bodyL, H - floor, W]} /><meshStandardMaterial color={c} roughness={0.38} /></mesh>
      {kind !== 'van' && <>
        <B p={[bx, floor + 0.05, 0]} s={[bodyL + 0.02, 0.12, W + 0.02]} c="#aab2ba" /><B p={[bx, H - 0.05, 0]} s={[bodyL + 0.02, 0.1, W + 0.02]} c="#aab2ba" />
        <B p={[-hl + 0.02, floor + (H - floor) / 2, 0]} s={[0.05, H - floor - 0.1, 0.05]} c="#8a929b" />
        <B p={[bx, floor - 0.18, 0]} s={[bodyL * 0.98, 0.24, 0.9]} c={DARK} />
        {[-1, 1].map((s) => <B key={s} p={[bx + bodyL * 0.05, 0.75, s * (hw - 0.05)]} s={[bodyL * 0.36, 0.55, 0.04]} c="#c3c9cf" />)}
        <B p={[hl - cab.l - 1, 0.85, 0]} s={[3.6, 0.24, 0.9]} c={DARK} />
        {[-1, 1].map((s) => <mesh key={`t${s}`} material={mat('#c81e2b', { emissive: '#7a0d14' })} position={[-hl - 0.02, floor - 0.12, s * hw * 0.82]}><boxGeometry args={[0.05, 0.12, 0.3]} /></mesh>)}
      </>}
      {[-1, 1].flatMap((s) => axles.map((x) => <Wheel key={`${s}${x}`} x={x} z={s * (hw - 0.18)} r={r} w={0.3} />))}
    </group>
  );
}
