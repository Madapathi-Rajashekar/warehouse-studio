'use client';
import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas, useThree } from '@react-three/fiber';
import { create } from 'zustand';
import { CATALOG } from '@/lib/model/catalog';
import { newItem } from '@/lib/model/factory';
import { ItemModel } from '../view3d/models';
import Storage3D from '../view3d/Storage3D';

/**
 * Library pictures are rendered from the same procedural models the 3D view uses,
 * so a tile always shows exactly what will be placed. Rendered once per page load.
 */
export const useThumbs = create<{ urls: Record<string, string> }>(() => ({ urls: {} }));

const SIZE = 192;
const ISO = new THREE.Vector3(1, 0.82, 1).normalize();

export default function ThumbBaker() {
  const [done, setDone] = useState(false);
  if (done) return null;
  return (
    <div aria-hidden style={{ position: 'fixed', left: -10000, top: 0, width: SIZE, height: SIZE, pointerEvents: 'none' }}>
      <Canvas orthographic frameloop="never" dpr={1} gl={{ preserveDrawingBuffer: true, alpha: true, antialias: true }} style={{ width: SIZE, height: SIZE }}>
        <hemisphereLight args={['#ffffff', '#b9c0c8', 2.4]} />
        <directionalLight position={[-6, 12, -3]} intensity={2.6} />
        <directionalLight position={[8, 6, 10]} intensity={0.9} />
        <Shots onDone={() => setDone(true)} />
      </Canvas>
    </div>
  );
}

function Shots({ onDone }: { onDone: () => void }) {
  const [i, setI] = useState(0);
  const entry = CATALOG[i];
  const item = useMemo(() => (entry ? newItem(entry.type, { x: 0, y: 0 }) : null), [entry]);
  const group = useRef<THREE.Group>(null);
  const { gl, scene, camera } = useThree();

  useLayoutEffect(() => {
    if (!item || !group.current) {
      onDone();
      return;
    }
    const box = new THREE.Box3().setFromObject(group.current);
    if (box.isEmpty()) box.setFromCenterAndSize(new THREE.Vector3(), new THREE.Vector3(1, 1, 1));
    const c = box.getCenter(new THREE.Vector3());
    const cam = camera as THREE.OrthographicCamera;
    cam.position.copy(c).add(ISO.clone().multiplyScalar(200));
    cam.up.set(0, 1, 0);
    cam.lookAt(c);
    cam.updateMatrixWorld();
    const inv = cam.matrixWorldInverse;
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < 8; k++) {
      const v = new THREE.Vector3(k & 1 ? box.max.x : box.min.x, k & 2 ? box.max.y : box.min.y, k & 4 ? box.max.z : box.min.z).applyMatrix4(inv);
      x0 = Math.min(x0, v.x); x1 = Math.max(x1, v.x); y0 = Math.min(y0, v.y); y1 = Math.max(y1, v.y);
    }
    const half = (Math.max(x1 - x0, y1 - y0) / 2) * 1.08;
    const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
    Object.assign(cam, { left: cx - half, right: cx + half, top: cy + half, bottom: cy - half, near: 1, far: 1000, zoom: 1 });
    cam.updateProjectionMatrix();
    gl.setClearColor(0x000000, 0);
    gl.render(scene, cam);
    const url = gl.domElement.toDataURL('image/png');
    useThumbs.setState((s) => ({ urls: { ...s.urls, [item.type]: url } }));
    // Next picture on the next frame: a synchronous chain of 60+ updates trips React's loop guard.
    const raf = requestAnimationFrame(() => setI((n) => n + 1));
    return () => cancelAnimationFrame(raf);
  }, [item]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!item) return null;
  return (
    <group ref={group} key={item.type}>
      <ItemModel item={item} />
      <Storage3D items={[item]} fill={0.8} signs={false} />
    </group>
  );
}
