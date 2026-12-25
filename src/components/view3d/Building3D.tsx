'use client';
import { memo, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';
import type { Item, Project, Pt } from '@/lib/model/types';
import { bounds, pointInPolygon } from '@/lib/geometry/polygon';
import { edgeOpenings } from '@/lib/geometry/walls';
import { useStore } from '@/store/project';
import { mat, unitBox, unitCyl } from './models';
import { concrete, concreteRough, ribs } from './textures';

/** Floor, walls, roof and ceiling steelwork. */
export const SEL_TINT = '#bcd0f2';
/** The yard lies this far below the floor when the building has raised docks, so trailers line up with it. */
export const yardDrop = (items: Item[]) => (items.some((i) => i.type === 'gate-bridge') ? 1.1 : 0);

export function planShape(pts: Pt[]) {
  const s = new THREE.Shape();
  pts.forEach((p, i) => (i ? s.lineTo(p.x, -p.y) : s.moveTo(p.x, -p.y)));
  s.closePath();
  return s;
}
const selectBuilding = () => useStore.getState().select([{ kind: 'building', id: 'building' }]);

export const Floor = memo(function Floor({ outline, color, selected, drop }: { outline: Pt[]; color: string; selected: boolean; drop: number }) {
  const [top, side] = useMemo(() => {
    const t = new THREE.ShapeGeometry(planShape(outline)).rotateX(-Math.PI / 2);
    const d = 0.25 + drop;
    const s = new THREE.ExtrudeGeometry(planShape(outline), { depth: d - 0.01, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, -d, 0);
    return [t, s];
  }, [outline, drop]);
  return (
    <group onDoubleClick={(e) => { e.stopPropagation(); selectBuilding(); }}>
      <mesh geometry={top} receiveShadow>
        <meshStandardMaterial map={concrete()} roughnessMap={concreteRough()} roughness={0.82} metalness={0} color={selected ? SEL_TINT : color} envMapIntensity={0.9} />
      </mesh>
      <mesh geometry={side} receiveShadow><meshStandardMaterial color="#a4a8ac" roughness={0.95} /></mesh>
    </group>
  );
});

type Piece = { cx: number; cz: number; ry: number; len: number; y0: number; y1: number };

/** Box whose texture coordinates run in metres, so cladding ribs keep their size on every piece. */
function cladBox(len: number, h: number, t: number) {
  const g = new THREE.BoxGeometry(len, h, t);
  const uv = g.attributes.uv;
  for (let k = 0; k < uv.count; k++) uv.setX(k, uv.getX(k) * len);
  return g;
}

/**
 * Outer walls. In outside views with the roof off, walls between the camera and the hall drop to a low
 * upstand, so you always look into the building.
 */
export function ExteriorWalls({ project, cutaway }: { project: Project; cutaway: boolean }) {
  const { outline, clearHeight: H, wallThickness: T, wallColor } = project.building;
  const sel = useStore((s) => s.selection.some((x) => x.kind === 'building'));
  const openings = useMemo(() => edgeOpenings(outline, project.items, T + 0.6), [outline, project.items, T]);
  const edges = useMemo(() => {
    let area = 0;
    outline.forEach((a, i) => { const c = outline[(i + 1) % outline.length]; area += a.x * c.y - c.x * a.y; });
    const sign = area > 0 ? 1 : -1;
    return outline.flatMap((a, i) => {
      const c = outline[(i + 1) % outline.length];
      const dx = c.x - a.x, dy = c.y - a.y, L = Math.hypot(dx, dy);
      if (L === 0) return [];
      const ux = dx / L, uy = dy / L, ry = -Math.atan2(dy, dx);
      const full: Piece[] = [], low: Piece[] = [];
      const add = (to: Piece[], s: number, e: number, y0: number, y1: number, h: number) => {
        if (e - s <= 1e-3 || y1 - y0 <= 1e-3) return;
        const ext = y0 === 0 && y1 === h ? T / 2 : 0; // close the corner joints
        const s2 = s === 0 ? s - ext : s, e2 = e === L ? e + ext : e, m = (s2 + e2) / 2;
        to.push({ cx: a.x + ux * m, cz: a.y + uy * m, ry, len: e2 - s2, y0, y1 });
      };
      let cur = 0;
      for (const o of openings[i]) {
        add(full, cur, o.from, 0, H, H);
        add(full, o.from, o.to, Math.min(H, o.top), H, H);
        add(full, o.from, o.to, 0, Math.max(0, o.bottom), H);
        add(low, cur, o.from, 0, 0.45, 0.45);
        cur = Math.max(cur, o.to);
      }
      add(full, cur, L, 0, H, H);
      add(low, cur, L, 0, 0.45, 0.45);
      return [{ full, low, mid: { x: (a.x + c.x) / 2, y: (a.y + c.y) / 2 }, n: { x: sign * uy, y: -sign * ux } }];
    });
  }, [outline, openings, H, T]);

  const refs = useRef<({ full: THREE.Group | null; low: THREE.Group | null } | undefined)[]>([]);
  useFrame(({ camera }) => {
    edges.forEach((e, i) => {
      const r = refs.current[i];
      if (!r?.full || !r.low) return;
      const front = cutaway && (camera.position.x - e.mid.x) * e.n.x + (camera.position.z - e.mid.y) * e.n.y > 0;
      r.full.visible = !front;
      r.low.visible = front;
    });
  });
  const click = (e: { stopPropagation: () => void }) => { e.stopPropagation(); selectBuilding(); };
  return (
    <group>
      {edges.map((e, i) => (
        <group key={i}>
          <group ref={(g) => { (refs.current[i] ??= { full: null, low: null }).full = g; }}>
            {e.full.map((p, k) => <Wall key={k} p={p} H={H} T={T} color={sel ? SEL_TINT : wallColor} onClick={click} />)}
          </group>
          <group ref={(g) => { (refs.current[i] ??= { full: null, low: null }).low = g; }} visible={false}>
            {e.low.map((p, k) => <mesh key={k} geometry={unitBox} material={mat(sel ? SEL_TINT : '#dfe3e8')} position={[p.cx, 0.225, p.cz]} rotation={[0, p.ry, 0]} scale={[p.len, 0.45, T]} castShadow receiveShadow onClick={click} />)}
          </group>
        </group>
      ))}
    </group>
  );
}

function Wall({ p, H, T, color, onClick }: { p: Piece; H: number; T: number; color: string; onClick: (e: { stopPropagation: () => void }) => void }) {
  const band = p.y1 === H && H > 4 ? 0.9 : 0;
  const plinth = p.y0 === 0 && p.y1 > 1.2 ? 1 : 0;
  const y0 = p.y0 + plinth, y1 = p.y1 - band;
  const geo = useMemo(() => cladBox(p.len, Math.max(0.01, y1 - y0), T), [p.len, y0, y1, T]);
  return (
    <group position={[p.cx, 0, p.cz]} rotation={[0, p.ry, 0]} onClick={onClick}>
      <mesh geometry={geo} position={[0, (y0 + y1) / 2, 0]} castShadow receiveShadow>
        <meshStandardMaterial color={color} roughness={0.6} metalness={0} bumpMap={ribs()} bumpScale={0.7} />
      </mesh>
      {plinth > 0 && <mesh geometry={unitBox} material={mat('#b4b9be', { rough: 0.95 })} position={[0, 0.5, 0]} scale={[p.len, 1, T + 0.06]} receiveShadow castShadow />}
      {band > 0 && <mesh geometry={unitBox} material={mat('#1553b6', { rough: 0.45, metal: 0.2 })} position={[0, H - band / 2, 0]} scale={[p.len, band, T + 0.08]} castShadow />}
    </group>
  );
}

/** Roof seen from outside: membrane, parapet and rows of rooflights. */
export function Roof({ outline, height, color }: { outline: Pt[]; height: number; color: string }) {
  const geo = useMemo(() => new THREE.ExtrudeGeometry(planShape(outline), { depth: 0.35, bevelEnabled: false }).rotateX(-Math.PI / 2).translate(0, height, 0), [outline, height]);
  const lights = useMemo(() => {
    const b = bounds(outline), out: Pt[] = [];
    for (let x = b.minX + 8; x < b.maxX - 4; x += 12) for (let y = b.minY + 8; y < b.maxY - 4; y += 10) if (pointInPolygon({ x, y }, outline)) out.push({ x, y });
    return out;
  }, [outline]);
  return (
    <group>
      <mesh geometry={geo} castShadow receiveShadow><meshStandardMaterial color={color} roughness={0.9} /></mesh>
      {lights.map((q, i) => <mesh key={i} geometry={unitBox} material={mat('#dcecf7', { rough: 0.15 })} position={[q.x, height + 0.5, q.y]} scale={[2.4, 0.3, 1.6]} castShadow />)}
    </group>
  );
}

/** Ceiling as seen from inside: decking, lattice trusses, columns and LED high-bay lamps. */
export function Ceiling({ outline, height }: { outline: Pt[]; height: number }) {
  const b = bounds(outline);
  const deck = useMemo(() => new THREE.ShapeGeometry(planShape(outline)).rotateX(-Math.PI / 2).translate(0, height + 1.3, 0), [outline, height]);
  const { bars, lamps } = useMemo(() => {
    const bars: THREE.Matrix4[] = [], lamps: THREE.Matrix4[] = [];
    const one = new THREE.Quaternion();
    const bar = (x: number, y: number, z: number, sx: number, sy: number, sz: number, rx = 0) => bars.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), rx ? new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, 0, 0)) : one, new THREE.Vector3(sx, sy, sz)));
    const cz = (b.minY + b.maxY) / 2, n = Math.max(1, Math.round(b.width / 8)), step = b.width / n;
    for (let k = 0; k <= n; k++) {
      const x = b.minX + k * step, m = Math.max(2, Math.round(b.height / 2));
      bar(x, height + 0.1, cz, 0.16, 0.16, b.height); bar(x, height + 1.2, cz, 0.18, 0.18, b.height);
      const dz = b.height / m, len = Math.hypot(dz, 1.1);
      for (let j = 0; j < m; j++) bar(x, height + 0.65, b.minY + (j + 0.5) * dz, 0.08, 0.08, len, (j % 2 ? 1 : -1) * Math.atan2(1.1, dz));
    }
    for (let z = b.minY + 1.5; z < b.maxY; z += 3) bar((b.minX + b.maxX) / 2, height + 1.28, z, b.width, 0.12, 0.08);
    for (let x = b.minX + step / 2; x < b.maxX; x += step) for (let z = b.minY + 3; z < b.maxY; z += 6) if (pointInPolygon({ x, y: z }, outline)) lamps.push(new THREE.Matrix4().compose(new THREE.Vector3(x, height - 0.05, z), one, new THREE.Vector3(1.5, 0.08, 0.32)));
    return { bars, lamps };
  }, [outline, height]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <group>
      <mesh geometry={deck}><meshStandardMaterial color="#cfd5db" roughness={0.7} side={THREE.DoubleSide} /></mesh>
      <Repeat list={bars} material={mat('#aeb7c0', { rough: 0.5, metal: 0.3 })} />
      <Repeat list={lamps} material={lampMat} />
    </group>
  );
}
const lampMat = new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#f4f8ff', emissiveIntensity: 2.2 });

/** One shape repeated: a single draw call. */
export function Repeat({ list, material, geometry = unitBox, shadow }: { list: THREE.Matrix4[]; material: THREE.Material; geometry?: THREE.BufferGeometry; shadow?: boolean }) {
  const ref = useRef<THREE.InstancedMesh>(null);
  useLayoutEffect(() => {
    list.forEach((m, i) => ref.current?.setMatrixAt(i, m));
    if (ref.current) { ref.current.instanceMatrix.needsUpdate = true; ref.current.computeBoundingSphere(); }
  }, [list]);
  if (!list.length) return null;
  return <instancedMesh key={list.length} ref={ref} args={[geometry, material, list.length]} castShadow={shadow} receiveShadow raycast={() => null} />;
}

/** Steps or a ramp outside doors at floor level when the yard is lower. */
export function DoorSteps({ items, drop }: { items: Item[]; drop: number }) {
  if (!drop) return null;
  return (
    <group>
      {items.filter((i) => ['door', 'emergency-exit', 'gate-flat'].includes(i.type)).map((i) => (
        <group key={i.id} position={[i.x, 0, i.y]} rotation={[0, (-i.rotation * Math.PI) / 180, 0]}>
          {i.type === 'gate-flat'
            ? <mesh geometry={unitBox} material={mat('#a4a8ac')} position={[0, -drop / 2 - 0.1, -5]} rotation={[-Math.atan2(drop, 9.5), 0, 0]} scale={[i.length + 1, 0.2, 9.7]} receiveShadow castShadow />
            : <>
                <mesh geometry={unitBox} material={mat('#a4a8ac')} position={[0, -drop / 2, -0.8]} scale={[i.length + 0.6, drop, 1.3]} castShadow receiveShadow />
                {Array.from({ length: 5 }, (_, k) => <mesh key={k} geometry={unitBox} material={mat('#a4a8ac')} position={[0, -drop + ((5 - k) * drop) / 12, -1.6 - k * 0.3]} scale={[i.length + 0.6, ((5 - k) * drop) / 6, 0.3]} castShadow receiveShadow />)}
                {[-1, 1].map((s) => <mesh key={`r${s}`} geometry={unitCyl} material={mat('#8a929b', { metal: 0.6, rough: 0.4 })} position={[s * (i.length / 2 + 0.25), 0.5, -1.4]} scale={[0.025, 1, 0.025]} castShadow />)}
              </>}
        </group>
      ))}
    </group>
  );
}
