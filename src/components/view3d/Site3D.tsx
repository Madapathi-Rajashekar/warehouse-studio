'use client';
import { memo, useMemo } from 'react';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Item, Pt } from '@/lib/model/types';
import { bounds } from '@/lib/geometry/polygon';
import { yardMargin } from '@/lib/model/drive';
import { rng } from '@/lib/calc/simulate';
import { mat, unitBox } from './models';
import { asphalt, grass } from './textures';
import { Repeat } from './Building3D';

/** Yard, kerb, grass and trees around the building. Decoration only: nothing here is measured. */
const crown = (seed: number) => {
  const r = rng(seed), parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < 9; k++) {
    const a = r() * Math.PI * 2, d = k ? 0.35 + r() * 0.3 : 0, s = k ? 0.38 + r() * 0.24 : 0.68;
    parts.push(new THREE.IcosahedronGeometry(s, 2).translate(Math.cos(a) * d, (r() - 0.35) * 0.8, Math.sin(a) * d));
  }
  const g = mergeGeometries(parts)!;
  const p = g.attributes.position;
  for (let k = 0; k < p.count; k++) { const n = Math.sin(p.getX(k) * 13) * Math.cos(p.getY(k) * 11) * Math.sin(p.getZ(k) * 12) * 0.06; p.setXYZ(k, p.getX(k) * (1 + n), p.getY(k) * (1 + n), p.getZ(k) * (1 + n)); }
  g.computeVertexNormals();
  return g;
};
const CROWNS = [crown(3), crown(11), crown(29)];
const LEAF = ['#5d7a45', '#6b8449', '#4f6d40'].map((c) => new THREE.MeshStandardMaterial({ color: c, roughness: 1 }));
const BARK = new THREE.MeshStandardMaterial({ color: '#6d5a48', roughness: 1 });
const trunk = new THREE.CylinderGeometry(0.1, 0.17, 1, 7).translate(0, 0.5, 0);

let fade: THREE.CanvasTexture | null = null;
function fadeMask() {
  if (fade) return fade;
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!, r = g.createRadialGradient(256, 256, 0, 256, 256, 256);
  r.addColorStop(0, '#fff'); r.addColorStop(0.5, '#fff'); r.addColorStop(1, '#000');
  g.fillStyle = r; g.fillRect(0, 0, 512, 512);
  return (fade = new THREE.CanvasTexture(c));
}

export const Site = memo(function Site({ outline, items, drop }: { outline: Pt[]; items: Item[]; drop: number }) {
  const b = bounds(outline);
  const m = yardMargin(Math.max(b.width, b.height, 10));
  const cx = (b.minX + b.maxX) / 2, cz = (b.minY + b.maxY) / 2, W = b.width + 2 * m, D = b.height + 2 * m;
  const R = (Math.max(W, D) * 1.5) * 5;

  const ground = useMemo(() => {
    const g = new THREE.PlaneGeometry(2 * R, 2 * R).rotateX(-Math.PI / 2);
    // Two sets of coordinates: metres for the grass, 0 to 1 for the fade at the edge.
    g.setAttribute('uv1', g.attributes.uv.clone());
    const uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * 2 * R, uv.getY(k) * 2 * R);
    return g;
  }, [R]);
  const yard = useMemo(() => {
    const g = new THREE.PlaneGeometry(W, D).rotateX(-Math.PI / 2), uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setXY(k, uv.getX(k) * W, uv.getY(k) * D);
    return g;
  }, [W, D]);
  const mask = useMemo(() => { const t = fadeMask(); t.channel = 1; return t; }, []);

  const { trunks, crowns } = useMemo(() => {
    const r = rng(17), trunks: THREE.Matrix4[] = [], crowns: THREE.Matrix4[][] = [[], [], []];
    const tries = Math.round((W + D) / 2.4);
    for (let k = 0; k < tries; k++) {
      // Groups of trees along three sides; the yard entrance side stays open.
      const side = Math.floor(r() * 3), t = r(), out = 5 + r() * r() * 26;
      const x = side === 0 ? cx - W / 2 - out : side === 1 ? cx + W / 2 + out : cx - W / 2 + t * W;
      const z = side === 2 ? cz - D / 2 - out : cz - D / 2 + t * D * 0.86;
      const h = 5 + r() * 4.5, w = h * (0.3 + r() * 0.1), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, r() * 6, 0));
      trunks.push(new THREE.Matrix4().compose(new THREE.Vector3(x, 0, z), q, new THREE.Vector3(h / 7, h * 0.5, h / 7)));
      crowns[k % 3].push(new THREE.Matrix4().compose(new THREE.Vector3(x, h * 0.64, z), q, new THREE.Vector3(w, h * 0.36, w)));
    }
    return { trunks, crowns };
  }, [cx, cz, W, D]);

  // Bay lines either side of each dock
  const lines = useMemo(() => items.filter((i) => i.type === 'gate-bridge').flatMap((i) => {
    const base = new THREE.Matrix4().compose(new THREE.Vector3(i.x, 0, i.y), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (-i.rotation * Math.PI) / 180, 0)), new THREE.Vector3(1, 1, 1));
    const len = Math.min(15, m - 4);
    return [-1.75, 1.75].map((x) => base.clone().multiply(new THREE.Matrix4().compose(new THREE.Vector3(x, -0.018, -1.2 - len / 2), new THREE.Quaternion(), new THREE.Vector3(0.12, 0.01, len))));
  }), [items, m]);

  return (
    <group position={[0, -drop, 0]}>
      <mesh geometry={ground} position={[cx, -0.12, cz]} receiveShadow renderOrder={-2}>
        <meshStandardMaterial map={grass()} alphaMap={mask} transparent roughness={1} />
      </mesh>
      <mesh geometry={unitBox} material={mat('#c5cace', { rough: 0.95 })} position={[cx, -0.1, cz]} scale={[W + 0.5, 0.2, D + 0.5]} receiveShadow />
      <mesh geometry={yard} position={[cx, 0.005, cz]} receiveShadow><meshStandardMaterial map={asphalt()} roughness={0.96} /></mesh>
      <group position={[0, 0.03, 0]}><Repeat list={lines} material={mat('#f1f3f5', { rough: 0.9 })} /></group>
      <Repeat list={trunks} geometry={trunk} material={BARK} shadow />
      {crowns.map((c, i) => <Repeat key={i} list={c} geometry={CROWNS[i]} material={LEAF[i]} shadow />)}
    </group>
  );
});
