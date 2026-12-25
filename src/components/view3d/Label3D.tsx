'use client';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { useFrame } from '@react-three/fiber';

/** A text pill that keeps its size on screen. Drawn in the scene, so it also appears in pictures and videos. */
const D = 3; // canvas pixels per screen pixel
export default function Label3D({ text, position, on, span, onClick }: { text: string; position: [number, number, number]; on?: boolean; /** Metres it names: the label hides when that is too small on screen. */ span?: number; onClick?: () => void }) {
  const ref = useRef<THREE.Sprite>(null);
  const { tex, w, h } = useMemo(() => {
    const c = document.createElement('canvas'), g = c.getContext('2d')!;
    const font = `600 ${12 * D}px "Figtree Variable", Helvetica, Arial, sans-serif`;
    g.font = font;
    const w = Math.ceil(g.measureText(text).width / D) + 22, h = 28;
    c.width = w * D; c.height = h * D;
    g.font = font;
    g.shadowColor = 'rgba(27,31,39,.35)'; g.shadowBlur = 3 * D; g.shadowOffsetY = D;
    g.fillStyle = on ? '#1553b6' : '#ffffff';
    g.beginPath(); g.roundRect(3 * D, 3 * D, (w - 6) * D, 21 * D, 11 * D); g.fill();
    g.shadowColor = 'transparent';
    g.fillStyle = on ? '#ffffff' : '#1b1f27'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, (w * D) / 2, 14 * D);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 4;
    return { tex, w, h };
  }, [text, on]);
  useEffect(() => () => tex.dispose(), [tex]);
  const at = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera, size }) => {
    const s = ref.current;
    if (!s) return;
    const cam = camera as THREE.PerspectiveCamera & THREE.OrthographicCamera;
    // World size of one screen pixel at this distance.
    const px = cam.isPerspectiveCamera ? (2 * Math.tan((cam.fov * Math.PI) / 360) * cam.position.distanceTo(s.getWorldPosition(at))) / size.height : 1 / cam.zoom;
    s.visible = span === undefined || !!on || span / px > w * 0.6;
    s.scale.set(w * px, h * px, 1);
  });
  return (
    <sprite ref={ref} position={position} renderOrder={20} raycast={onClick ? THREE.Sprite.prototype.raycast : () => null} onClick={onClick && ((e) => { e.stopPropagation(); onClick(); })}>
      <spriteMaterial map={tex} depthTest={false} depthWrite={false} transparent toneMapped={false} />
    </sprite>
  );
}
