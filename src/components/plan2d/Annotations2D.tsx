'use client';
import { useEffect, useState } from 'react';
import { Arrow, Ellipse, Group, Image as KImage, Line, Rect, Text } from 'react-konva';
import type Konva from 'konva';
import type { Annotation, Asset, EntityRef } from '@/lib/model/types';
import { loadImage, tintedDataUrl } from '@/lib/io/tint';

type Down = (ref: EntityRef, locked: boolean) => (e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) => void;
type TEnd = (ref: EntityRef) => (e: Konva.KonvaEventObject<Event>) => void;

/** Logo image, tinted on demand while keeping the PNG's transparency. */
export function useLogoImage(asset: Asset | undefined, mode: Annotation['logoMode'], tint?: string) {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    let live = true;
    if (!asset) return setImg(null);
    (async () => {
      const src = mode === 'tint' && tint ? await tintedDataUrl(asset.dataUrl, tint) : asset.dataUrl;
      const im = await loadImage(src);
      if (live) setImg(im);
    })().catch(() => live && setImg(null));
    return () => {
      live = false;
    };
  }, [asset, mode, tint]);
  return img;
}

const none = (c?: string) => !c || c === 'transparent';

export default function Annotations2D({ list, assets, selIds, sel, onDown, onTransformEnd, onEditText }: {
  list: Annotation[];
  assets: Asset[];
  selIds: Set<string>;
  sel: string;
  onDown: Down;
  onTransformEnd: TEnd;
  onEditText: (a: Annotation) => void;
}) {
  return (
    <>
      {[...list].sort((a, b) => a.z - b.z).map((a) => (
        <AnnotationNode key={a.id} a={a} asset={a.assetId ? assets.find((x) => x.id === a.assetId) : undefined} selected={selIds.has(a.id)} selColor={sel} onDown={onDown} onTransformEnd={onTransformEnd} onEditText={onEditText} />
      ))}
    </>
  );
}

function AnnotationNode({ a, asset, selected, selColor, onDown, onTransformEnd, onEditText }: {
  a: Annotation; asset?: Asset; selected: boolean; selColor: string; onDown: Down; onTransformEnd: TEnd; onEditText: (a: Annotation) => void;
}) {
  const img = useLogoImage(a.kind === 'logo' ? asset : undefined, a.logoMode, a.tint);
  const ref: EntityRef = { kind: 'annotation', id: a.id };
  const common = {
    id: `n-${a.id}`,
    x: a.x,
    y: a.y,
    rotation: a.rotation,
    opacity: a.opacity,
    onMouseDown: onDown(ref, a.locked),
    onTouchStart: onDown(ref, a.locked),
    onTransformEnd: onTransformEnd(ref),
  };
  const stroke = none(a.stroke) ? undefined : a.stroke;
  const fill = none(a.fill) ? undefined : a.fill;
  switch (a.kind) {
    case 'rect':
      return <Rect {...common} width={a.width} height={a.height} offsetX={a.width / 2} offsetY={a.height / 2} fill={fill} stroke={stroke ?? (selected ? selColor : undefined)} strokeWidth={a.strokeWidth || 0.001} cornerRadius={Math.min(a.cornerRadius ?? 0, a.width / 2, a.height / 2)} perfectDrawEnabled={false} hitStrokeWidth={0.5} />;
    case 'ellipse':
      return <Ellipse {...common} radiusX={a.width / 2} radiusY={a.height / 2} fill={fill} stroke={stroke} strokeWidth={a.strokeWidth} perfectDrawEnabled={false} />;
    case 'polygon':
      return <Line {...common} points={(a.points ?? []).flatMap((q) => [q.x, q.y])} closed fill={fill} stroke={stroke} strokeWidth={a.strokeWidth} perfectDrawEnabled={false} />;
    case 'line':
      return <Line {...common} points={(a.points ?? []).flatMap((q) => [q.x, q.y])} stroke={a.stroke} strokeWidth={a.strokeWidth} lineCap="round" hitStrokeWidth={Math.max(0.6, a.strokeWidth * 3)} />;
    case 'arrow': {
      const w = Math.max(0.05, a.strokeWidth);
      return <Arrow {...common} points={(a.points ?? []).flatMap((q) => [q.x, q.y])} stroke={a.stroke} fill={a.stroke} strokeWidth={w} pointerLength={w * 5} pointerWidth={w * 5} lineCap="round" hitStrokeWidth={Math.max(0.6, w * 3)} />;
    }
    case 'text': {
      const fs = a.fontSize ?? 0.8;
      return (
        <Group {...common} onDblClick={() => !a.locked && onEditText(a)} onDblTap={() => !a.locked && onEditText(a)}>
          <Rect width={a.width} height={a.height} offsetX={a.width / 2} offsetY={a.height / 2} fill={none(a.background) ? (selected ? 'rgba(0,113,227,0.06)' : 'rgba(0,0,0,0.001)') : a.background} cornerRadius={Math.min(a.height / 4, fs / 3)} stroke={selected ? selColor : undefined} strokeWidth={1} strokeScaleEnabled={false} dash={selected ? [4, 3] : undefined} />
          <Text text={a.text ?? ''} width={a.width} height={a.height} offsetX={a.width / 2} offsetY={a.height / 2} padding={fs * 0.15} fontSize={fs} lineHeight={1.15} fontStyle="600" fontFamily="-apple-system, BlinkMacSystemFont, 'SF Pro Text', Inter, sans-serif" fill={a.textColor ?? '#1d1d1f'} align={a.align ?? 'center'} verticalAlign="middle" listening={false} />
        </Group>
      );
    }
    case 'logo':
      return (
        <Group {...common}>
          {img ? (
            <KImage image={img} width={a.width} height={a.height} offsetX={a.width / 2} offsetY={a.height / 2} />
          ) : (
            <Rect width={a.width} height={a.height} offsetX={a.width / 2} offsetY={a.height / 2} stroke="#a1a1a6" strokeWidth={1} strokeScaleEnabled={false} dash={[4, 4]} />
          )}
          {selected && <Rect width={a.width} height={a.height} offsetX={a.width / 2} offsetY={a.height / 2} stroke={selColor} strokeWidth={1} strokeScaleEnabled={false} dash={[4, 3]} listening={false} />}
        </Group>
      );
  }
}
