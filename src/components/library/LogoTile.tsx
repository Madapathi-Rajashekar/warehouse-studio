'use client';
import { useRef, useState } from 'react';
import { useStore } from '@/store/project';
import { readPng } from '@/lib/io/tint';
import { newAnnotation, nextZ } from '@/lib/model/annotations';
import { centroid } from '@/lib/geometry/polygon';
import { uid } from '@/lib/model/factory';
import type { Asset } from '@/lib/model/types';
import Icon from '../Icon';

/** Your own logo as a PNG, placed on the floor or a wall. */
export default function LogoTile() {
  const assets = useStore((s) => s.project.assets);
  const ref = useRef<HTMLInputElement>(null);
  const [err, setErr] = useState('');

  const place = (a: Asset) => {
    const s = useStore.getState();
    const c = centroid(s.project.building.outline);
    const w = 6;
    s.addAnnotation(newAnnotation('logo', c, nextZ(s.project.annotations), { assetId: a.id, width: w, height: (w * a.height) / a.width }));
    window.dispatchEvent(new Event('plan:placed'));
  };
  const upload = async (f: File) => {
    setErr('');
    try {
      const png = await readPng(f);
      const a: Asset = { id: uid('img'), name: f.name, ...png };
      useStore.getState().addAsset(a);
      place(a);
    } catch (e) {
      setErr((e as Error).message);
    }
  };

  return (
    <div className="rounded-[10px] p-2.5 flex flex-col gap-2" style={{ background: '#fff' }}>
      <div className="flex items-center gap-2 text-[12.5px] font-semibold"><Icon name="image" size={16} stroke={1.6} /> Your logo</div>
      {!assets.length && (
        <p className="text-[11.5px] text-[var(--ink-2)] leading-snug">
          Add a PNG with a transparent background to place it on the floor or a wall.
        </p>
      )}
      {!!assets.length && (
        <div className="grid grid-cols-2 gap-1">
          {assets.map((a) => (
            <button key={a.id} className="tile" onClick={() => place(a)} title={`Place ${a.name}`}>
              <div className="tile-pic" style={{ background: 'repeating-conic-gradient(#eee 0 25%, #fff 0 50%) 0 0 / 12px 12px' }}><img src={a.dataUrl} alt={a.name} /></div>
              <span className="tile-name truncate">{a.name}</span>
            </button>
          ))}
        </div>
      )}
      <button className="btn btn-sm justify-center" onClick={() => ref.current?.click()}>Choose a PNG</button>
      <input ref={ref} type="file" accept="image/png" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ''; }} />
      {err && <p className="text-[11.5px]" style={{ color: 'var(--err)' }}>{err}</p>}
    </div>
  );
}
