'use client';
import type { LibraryAsset } from '@/lib/model/library';
import { rectPolygon } from '@/lib/geometry/polygon';

/** Top-down sketch of a saved asset: zones underneath, then object footprints, then walls. */
export default function AssetThumb({ asset }: { asset: LibraryAsset }) {
  const pad = Math.max(asset.size.length, asset.size.width) * 0.08 + 0.05;
  const w = asset.size.length + 2 * pad, h = asset.size.width + 2 * pad;
  const pts = (q: { x: number; y: number }[]) => q.map((p) => `${p.x},${p.y}`).join(' ');
  const line = Math.max(w, h) / 90;
  return (
    <svg viewBox={`${-w / 2} ${-h / 2} ${w} ${h}`} style={{ width: '88%', aspectRatio: '4 / 3' }} aria-hidden preserveAspectRatio="xMidYMid meet">
      {asset.zones.map((z, i) => <polygon key={`z${i}`} points={pts(z.polygon)} fill={z.color} stroke="#1c2a31" strokeOpacity={0.25} strokeWidth={line} />)}
      {asset.items.map((it, i) => (
        <polygon key={`i${i}`} points={pts(rectPolygon(it.x, it.y, it.length, it.width, it.rotation))} fill={it.color} fillOpacity={0.85} stroke="#1c2a31" strokeOpacity={0.45} strokeWidth={line} />
      ))}
      {asset.walls.map((wl, i) => <line key={`w${i}`} x1={wl.a.x} y1={wl.a.y} x2={wl.b.x} y2={wl.b.y} stroke="#495057" strokeWidth={Math.max(wl.thickness, line * 2)} strokeLinecap="square" />)}
    </svg>
  );
}
