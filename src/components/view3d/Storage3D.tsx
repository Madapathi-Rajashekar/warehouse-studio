'use client';
import { useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Item } from '@/lib/model/types';
import { catalogEntry } from '@/lib/model/catalog';
import { bayPitch, levelPitch, PALLET, RACK } from '@/lib/calc/rack';
import { rng } from '@/lib/calc/simulate';
import { cartons, sign } from './textures';

/**
 * Pallet racks, floor stacks and pallets for the whole scene. Thousands of parts are drawn in about ten calls
 * by repeating one shape per kind. How many positions hold a pallet follows the calculated occupancy.
 */
const box = new THREE.BoxGeometry(1, 1, 1);

/** Euro pallet: five top boards, nine blocks, three runners. Local x = 1.2 m, z = 0.8 m, base at 0. */
const palletGeo = (() => {
  const parts: THREE.BufferGeometry[] = [];
  const add = (l: number, h: number, w: number, x: number, y: number, z: number) => parts.push(new THREE.BoxGeometry(l, h, w).translate(x, y, z));
  for (let k = 0; k < 5; k++) add(1.2, 0.022, k % 2 ? 0.1 : 0.145, 0, 0.133, -0.3275 + k * 0.16375);
  for (const z of [-0.35, 0, 0.35]) { add(1.2, 0.022, 0.1, 0, 0.011, z); for (const x of [-0.55, 0, 0.55]) add(0.1, 0.1, 0.12, x, 0.072, z); }
  return mergeGeometries(parts)!;
})();
/** Upright profile with a base plate, unit height. */
const uprightGeo = mergeGeometries([new THREE.BoxGeometry(0.09, 1, 0.012).translate(0, 0.5, -0.034), new THREE.BoxGeometry(0.012, 1, 0.07).translate(-0.039, 0.5, 0), new THREE.BoxGeometry(0.012, 1, 0.07).translate(0.039, 0.5, 0)])!;

type Kind = 'upright' | 'plate' | 'brace' | 'beam' | 'pallet' | 'load0' | 'load1' | 'load2' | 'wrap';
type Inst = { m: THREE.Matrix4; c?: THREE.Color };
const KINDS: Kind[] = ['upright', 'plate', 'brace', 'beam', 'pallet', 'load0', 'load1', 'load2', 'wrap'];

const M = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0, ry = 0) =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, 0)), new THREE.Vector3(sx, sy, sz));
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

const TINTS = ['#ffffff', '#f3e6d2', '#fff4e2', '#e9d9c3', '#f7efe6'].map((c) => new THREE.Color(c));
const WRAPS = ['#e9eef3', '#dfe6ee', '#d3dce6', '#f1f3f5'].map((c) => new THREE.Color(c));
const WOOD = ['#c79f6b', '#b88f5c', '#d2ad7c'].map((c) => new THREE.Color(c));

export const isStorage3D = (it: Item) => !!it.rack || ['floorStack', 'loadedPallet'].includes(catalogEntry(it.type)?.model ?? '');

export function storageParts(items: Item[], fill: number): Record<Kind, Inst[]> {
  const out = Object.fromEntries(KINDS.map((k) => [k, [] as Inst[]])) as unknown as Record<Kind, Inst[]>;
  for (const it of items) {
    if (!isStorage3D(it)) continue;
    const base = M(it.x, it.elevation, it.y, 1, 1, 1, 0, (-it.rotation * Math.PI) / 180);
    const put = (k: Kind, m: THREE.Matrix4, c?: THREE.Color) => out[k].push({ m: base.clone().multiply(m), c });
    const r = rng(hash(it.id));
    /** A loaded pallet with its long side along local z (as stored in a rack). */
    const load = (x: number, y: number, z: number, h: number, turn = Math.PI / 2) => {
      put('pallet', M(x, y, z, 1, 1, 1, 0, turn), WOOD[Math.floor(r() * 3)]);
      const goods = Math.max(0.2, (h - PALLET.height) * (0.72 + r() * 0.28));
      const v = r(), kind: Kind = v < 0.3 ? 'load0' : v < 0.55 ? 'load1' : v < 0.76 ? 'load2' : 'wrap';
      put(kind, M(x, y + PALLET.height + goods / 2, z, 1.14 - r() * 0.08, goods, 0.76 - r() * 0.05, 0, turn + (r() - 0.5) * 0.03), kind === 'wrap' ? WRAPS[Math.floor(r() * 4)] : TINTS[Math.floor(r() * 5)]);
    };
    const s = it.rack;
    if (s) {
      const pitch = bayPitch(s.palletsPerBay), lp = levelPitch(s.loadHeight);
      const top = (s.levels - 1) * lp + 0.55, x0 = -it.length / 2 + RACK.upright / 2;
      const steel = new THREE.Color(it.color), depth = RACK.depth;
      for (const zc of s.sides === 2 ? [-(depth + RACK.flueGap) / 2, (depth + RACK.flueGap) / 2] : [0]) {
        for (let b = 0; b <= s.bays; b++) {
          const x = x0 + b * pitch;
          for (const e of [-1, 1]) {
            put('upright', M(x, 0, zc + e * (depth / 2 - 0.05), 1, top, 1), steel);
            put('plate', M(x, 0.006, zc + e * (depth / 2 - 0.05), 0.15, 0.012, 0.14));
          }
          const n = Math.max(1, Math.round(top / 1.3)), dz = depth - 0.16, dy = top / n;
          for (let k = 0; k < n; k++) {
            put('brace', M(x, k * dy + 0.12, zc, 0.03, 0.03, dz), steel);
            put('brace', M(x, (k + 0.5) * dy + 0.06, zc, 0.03, 0.03, Math.hypot(dz, dy - 0.12), (k % 2 ? 1 : -1) * Math.atan2(dy - 0.12, dz)), steel);
          }
        }
        for (let b = 0; b < s.bays; b++) {
          const xc = x0 + (b + 0.5) * pitch;
          for (let l = 0; l < s.levels; l++) {
            const y = l * lp;
            if (l) for (const e of [-1, 1]) put('beam', M(xc, y - RACK.beam / 2, zc + e * (depth / 2 - 0.05), pitch - RACK.upright, RACK.beam, 0.05));
            for (let k = 0; k < s.palletsPerBay; k++) if (r() < fill) load(xc + (k - (s.palletsPerBay - 1) / 2) * RACK.palletPitch, y, zc, s.loadHeight);
          }
        }
      }
    } else if (catalogEntry(it.type)?.model === 'floorStack') {
      const nx = Math.max(1, Math.floor(it.length / 1.22)), nz = Math.max(1, Math.floor(it.width / 0.83));
      const tiers = Math.max(1, Math.round((it.storagePositions ?? nx * nz) / (nx * nz))), h = it.height / tiers;
      for (let a = 0; a < nx; a++) for (let c = 0; c < nz; c++) for (let t = 0; t < tiers; t++) load((a - (nx - 1) / 2) * (it.length / nx), t * h, (c - (nz - 1) / 2) * (it.width / nz), h, 0);
    } else load(0, 0, 0, it.height, 0);
  }
  return out;
}

const materials = (() => {
  let m: Record<Kind, THREE.Material> | null = null;
  return () => (m ??= {
    upright: new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.35 }),
    plate: new THREE.MeshStandardMaterial({ color: '#8f979f', roughness: 0.4, metalness: 0.7 }),
    brace: new THREE.MeshStandardMaterial({ roughness: 0.45, metalness: 0.35 }),
    beam: new THREE.MeshStandardMaterial({ color: '#e85d0c', roughness: 0.42, metalness: 0.2 }),
    pallet: new THREE.MeshStandardMaterial({ roughness: 0.92 }),
    load0: new THREE.MeshStandardMaterial({ map: cartons(0), roughness: 0.88 }),
    load1: new THREE.MeshStandardMaterial({ map: cartons(1), roughness: 0.88 }),
    load2: new THREE.MeshStandardMaterial({ map: cartons(2), roughness: 0.88 }),
    // Stretch film: smooth and slightly shiny over pale goods.
    wrap: new THREE.MeshPhysicalMaterial({ roughness: 0.28, clearcoat: 0.6, clearcoatRoughness: 0.35 }),
  });
})();

function Batch({ kind, list }: { kind: Kind; list: Inst[] }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    const r = ref.current;
    if (!r) return;
    list.forEach((x, i) => { r.setMatrixAt(i, x.m); if (x.c) r.setColorAt(i, x.c); });
    r.instanceMatrix.needsUpdate = true;
    if (r.instanceColor) r.instanceColor.needsUpdate = true;
    // The colour attribute can arrive after the shader was built.
    (r.material as THREE.Material).needsUpdate = true;
    r.computeBoundingSphere();
  }, [list]);
  const geo = kind === 'pallet' ? palletGeo : kind === 'upright' ? uprightGeo : box;
  return <instancedMesh ref={ref} args={[geo, materials()[kind], list.length]} castShadow={!['plate', 'brace', 'pallet'].includes(kind)} receiveShadow raycast={() => null} />;
}

export default function Storage3D({ items, fill, signs = true }: { items: Item[]; fill: number; signs?: boolean }) {
  const parts = useMemo(() => storageParts(items, fill), [items, fill]);
  return (
    <group>
      {KINDS.map((k) => (parts[k].length ? <Batch key={`${k}${parts[k].length}`} kind={k} list={parts[k]} /> : null))}
      {signs && items.filter((i) => i.rack && i.label && i.label.length <= 3).map((i) => (
        <group key={i.id} position={[i.x, i.elevation, i.y]} rotation={[0, (-i.rotation * Math.PI) / 180, 0]}>
          {[-1, 1].map((e) => (
            <mesh key={e} position={[e * (i.length / 2 + 0.04), 2.6, 0]} rotation={[0, (e * Math.PI) / 2, 0]}>
              <planeGeometry args={[0.8, 0.8]} />
              <meshStandardMaterial map={sign(i.label!)} roughness={0.5} />
            </mesh>
          ))}
        </group>
      ))}
    </group>
  );
}
