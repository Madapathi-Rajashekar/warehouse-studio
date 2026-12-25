'use client';
import { useEffect, useMemo, useState } from 'react';
import * as THREE from 'three';
import type { ThreeEvent } from '@react-three/fiber';
import { useStore } from '@/store/project';
import type { Annotation, Asset, Pt } from '@/lib/model/types';
import { tintedDataUrl } from '@/lib/io/tint';

const deg = (d: number) => (d * Math.PI) / 180;
const none = (c?: string) => !c || c === 'transparent';

/** Decorative shapes, text and logos drawn as thin decals on the floor (or a logo on a wall). */
export default function Annotations3D({ list, assets, outline, wallThickness }: { list: Annotation[]; assets: Asset[]; outline: Pt[]; wallThickness: number }) {
  const sorted = [...list].sort((a, b) => a.z - b.z);
  return (
    <group>
      {sorted.map((a, k) => (
        <Decal key={a.id} a={a} lift={0.025 + k * 0.002} asset={a.assetId ? assets.find((x) => x.id === a.assetId) : undefined} outline={outline} wallThickness={wallThickness} />
      ))}
    </group>
  );
}

function select(e: ThreeEvent<MouseEvent>, id: string) {
  e.stopPropagation();
  const s = useStore.getState();
  s.select([{ kind: 'annotation', id }]);
  s.setRightTab('properties');
}

function Decal({ a, lift, asset, outline, wallThickness }: { a: Annotation; lift: number; asset?: Asset; outline: Pt[]; wallThickness: number }) {
  const shapeGeo = useMemo(() => {
    if (a.kind !== 'rect' && a.kind !== 'ellipse' && a.kind !== 'polygon') return null;
    const s = new THREE.Shape();
    if (a.kind === 'rect') {
      const w = a.width / 2, h = a.height / 2, r = Math.min(a.cornerRadius ?? 0, w, h);
      s.moveTo(-w + r, -h); s.lineTo(w - r, -h); s.quadraticCurveTo(w, -h, w, -h + r); s.lineTo(w, h - r); s.quadraticCurveTo(w, h, w - r, h);
      s.lineTo(-w + r, h); s.quadraticCurveTo(-w, h, -w, h - r); s.lineTo(-w, -h + r); s.quadraticCurveTo(-w, -h, -w + r, -h);
    } else if (a.kind === 'ellipse') {
      s.absellipse(0, 0, a.width / 2, a.height / 2, 0, Math.PI * 2, false, 0);
    } else {
      (a.points ?? []).forEach((p, i) => (i ? s.lineTo(p.x, p.y) : s.moveTo(p.x, p.y)));
      s.closePath();
    }
    const g = new THREE.ShapeGeometry(s, 24);
    g.rotateX(Math.PI / 2); // plan (x, y) → world (x, 0, y)
    return g;
  }, [a.kind, a.width, a.height, a.cornerRadius, a.points]);

  const tex = useAnnotationTexture(a, asset);
  const group = { position: [a.x, lift, a.y] as [number, number, number], rotation: [0, -deg(a.rotation), 0] as [number, number, number], onClick: (e: ThreeEvent<MouseEvent>) => select(e, a.id) };

  if (shapeGeo) {
    return (
      <group {...group}>
        {!none(a.fill) && (
          <mesh geometry={shapeGeo} receiveShadow>
            <meshStandardMaterial color={a.fill} transparent opacity={a.opacity} roughness={1} depthWrite={false} polygonOffset polygonOffsetFactor={-2} side={THREE.DoubleSide} />
          </mesh>
        )}
        {!none(a.stroke) && a.strokeWidth > 0 && <Outline a={a} />}
      </group>
    );
  }
  if (a.kind === 'line' || a.kind === 'arrow') return <group {...group}><Outline a={a} /></group>;

  if (a.kind === 'logo' && a.placement === 'wall') {
    const w = nearestWall({ x: a.x, y: a.y }, outline);
    if (!w || !tex) return null;
    const off = wallThickness / 2 + 0.03;
    return (
      <mesh position={[w.p.x + w.n.x * off, (a.elevation ?? 3) + a.height / 2, w.p.y + w.n.y * off]} rotation={[0, -Math.atan2(w.n.y, w.n.x) + Math.PI / 2, 0]} onClick={(e) => select(e, a.id)}>
        <planeGeometry args={[a.width, a.height]} />
        {/* Front side only: the logo faces outwards and is not shown mirrored from inside. */}
        <meshBasicMaterial map={tex} transparent opacity={a.opacity} depthWrite={false} />
      </mesh>
    );
  }
  if (!tex) return null;
  return (
    <mesh {...group} rotation={[-Math.PI / 2, 0, -deg(a.rotation)]}>
      <planeGeometry args={[a.width, a.height]} />
      <meshBasicMaterial map={tex} transparent opacity={a.opacity} depthWrite={false} polygonOffset polygonOffsetFactor={-3} />
    </mesh>
  );
}

function Outline({ a }: { a: Annotation }) {
  const pts: Pt[] = useMemo(() => {
    if (a.kind === 'line' || a.kind === 'arrow' || a.kind === 'polygon') return a.kind === 'polygon' ? [...(a.points ?? []), (a.points ?? [])[0]] : a.points ?? [];
    const n = 48;
    if (a.kind === 'ellipse') return Array.from({ length: n + 1 }, (_, k) => ({ x: (a.width / 2) * Math.cos((k / n) * Math.PI * 2), y: (a.height / 2) * Math.sin((k / n) * Math.PI * 2) }));
    const w = a.width / 2, h = a.height / 2;
    return [{ x: -w, y: -h }, { x: w, y: -h }, { x: w, y: h }, { x: -w, y: h }, { x: -w, y: -h }];
  }, [a.kind, a.points, a.width, a.height]);
  const wid = Math.max(0.03, a.strokeWidth);
  const segs = pts.slice(1).map((p, i) => ({ a: pts[i], b: p }));
  const last = segs[segs.length - 1];
  return (
    <group>
      {segs.map((sg, i) => {
        const L = Math.hypot(sg.b.x - sg.a.x, sg.b.y - sg.a.y);
        if (L < 1e-6) return null;
        return (
          <mesh key={i} position={[(sg.a.x + sg.b.x) / 2, 0.004, (sg.a.y + sg.b.y) / 2]} rotation={[-Math.PI / 2, 0, -Math.atan2(sg.b.y - sg.a.y, sg.b.x - sg.a.x)]}>
            <planeGeometry args={[L + wid, wid]} />
            <meshBasicMaterial color={a.stroke} transparent opacity={a.opacity} depthWrite={false} />
          </mesh>
        );
      })}
      {a.kind === 'arrow' && last && (() => {
        const ang = Math.atan2(last.b.y - last.a.y, last.b.x - last.a.x);
        const head = new THREE.Shape();
        head.moveTo(0, 0); head.lineTo(-wid * 5, wid * 2.5); head.lineTo(-wid * 5, -wid * 2.5); head.closePath();
        const g = new THREE.ShapeGeometry(head);
        g.rotateX(Math.PI / 2);
        return (
          <mesh geometry={g} position={[last.b.x, 0.006, last.b.y]} rotation={[0, -ang, 0]}>
            <meshBasicMaterial color={a.stroke} transparent opacity={a.opacity} side={THREE.DoubleSide} depthWrite={false} />
          </mesh>
        );
      })()}
    </group>
  );
}

/** Texture for text labels (drawn to a canvas) and logos (PNG, optionally tinted). */
function useAnnotationTexture(a: Annotation, asset?: Asset) {
  const [tex, setTex] = useState<THREE.Texture | null>(null);
  const key = a.kind === 'text' ? `${a.text}|${a.fontSize}|${a.textColor}|${a.background}|${a.align}|${a.width}|${a.height}` : a.kind === 'logo' ? `${asset?.id}|${a.logoMode}|${a.tint}` : '';
  useEffect(() => {
    let live = true;
    let made: THREE.Texture | null = null;
    if (a.kind === 'text') {
      const ppm = 64;
      const c = document.createElement('canvas');
      c.width = Math.max(8, Math.round(a.width * ppm));
      c.height = Math.max(8, Math.round(a.height * ppm));
      const ctx = c.getContext('2d')!;
      if (!none(a.background)) {
        ctx.fillStyle = a.background!;
        ctx.fillRect(0, 0, c.width, c.height);
      }
      const fs = (a.fontSize ?? 0.8) * ppm;
      ctx.font = `600 ${fs}px -apple-system, BlinkMacSystemFont, "SF Pro Text", Inter, sans-serif`;
      ctx.fillStyle = a.textColor ?? '#1d1d1f';
      ctx.textBaseline = 'middle';
      ctx.textAlign = (a.align ?? 'center') === 'center' ? 'center' : a.align === 'right' ? 'right' : 'left';
      const lines = (a.text ?? '').split('\n');
      const x = ctx.textAlign === 'center' ? c.width / 2 : ctx.textAlign === 'right' ? c.width - fs * 0.15 : fs * 0.15;
      lines.forEach((ln, i) => ctx.fillText(ln, x, c.height / 2 + (i - (lines.length - 1) / 2) * fs * 1.15));
      made = new THREE.CanvasTexture(c);
      made.colorSpace = THREE.SRGBColorSpace;
      setTex(made);
    } else if (a.kind === 'logo' && asset) {
      (async () => {
        const src = a.logoMode === 'tint' && a.tint ? await tintedDataUrl(asset.dataUrl, a.tint) : asset.dataUrl;
        const t = await new THREE.TextureLoader().loadAsync(src);
        t.colorSpace = THREE.SRGBColorSpace;
        if (live) {
          made = t;
          setTex(t);
        } else t.dispose();
      })().catch(() => undefined);
    } else setTex(null);
    return () => {
      live = false;
      made?.dispose();
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return tex;
}

/** Nearest building edge to a point, with the outward normal. */
export function nearestWall(p: Pt, outline: Pt[]) {
  let best: { p: Pt; n: Pt; d: number } | null = null;
  let area = 0;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    area += a.x * b.y - b.x * a.y;
  }
  const sign = area > 0 ? 1 : -1;
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i], b = outline[(i + 1) % outline.length];
    const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
    if (!L2) continue;
    const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2));
    const q = { x: a.x + dx * t, y: a.y + dy * t };
    const d = Math.hypot(p.x - q.x, p.y - q.y);
    const L = Math.sqrt(L2);
    // For a polygon with positive signed area (clockwise on screen), (dy, −dx) points outwards.
    const n = { x: (sign * dy) / L, y: (-sign * dx) / L };
    if (!best || d < best.d) best = { p: q, n, d };
  }
  return best;
}
