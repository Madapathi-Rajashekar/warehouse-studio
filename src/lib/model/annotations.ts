import type { Annotation, AnnotationKind, Pt } from './types';
import { uid } from './factory';

export function nextZ(list: Annotation[]) {
  return list.length ? Math.max(...list.map((a) => a.z)) + 1 : 0;
}

/** New decorative object with neutral styling. Sizes are whatever the user drew. */
export function newAnnotation(kind: AnnotationKind, at: Pt, z: number, extra: Partial<Annotation> = {}): Annotation {
  const base: Annotation = {
    id: uid('ann'),
    kind,
    x: at.x,
    y: at.y,
    width: 4,
    height: 3,
    rotation: 0,
    fill: kind === 'line' || kind === 'arrow' ? 'transparent' : '#e8f0fb',
    stroke: '#1d1d1f',
    strokeWidth: kind === 'line' || kind === 'arrow' ? 0.15 : 0.06,
    opacity: 1,
    cornerRadius: 0,
    locked: false,
    z,
  };
  if (kind === 'text') Object.assign(base, { text: 'Label', fontSize: 0.8, textColor: '#1d1d1f', align: 'center', background: '', fill: 'transparent', stroke: 'transparent', strokeWidth: 0, width: 6, height: 1.2 });
  if (kind === 'logo') Object.assign(base, { fill: 'transparent', stroke: 'transparent', strokeWidth: 0, logoMode: 'original', tint: '#1d1d1f', placement: 'floor', elevation: 3 });
  return { ...base, ...extra };
}
