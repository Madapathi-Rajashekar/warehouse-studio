'use client';
import { useStore } from '@/store/project';
import type { Annotation } from '@/lib/model/types';
import { Field, Num, Section, Txt } from '../ui';
import Icon from '../Icon';

const TITLE: Record<Annotation['kind'], string> = {
  rect: 'Rectangle', ellipse: 'Ellipse', polygon: 'Polygon', line: 'Line', arrow: 'Arrow', text: 'Text label', logo: 'Logo',
};

/** Properties of a decorative shape, text label or logo. */
export default function AnnotationProps({ a }: { a: Annotation }) {
  const s = useStore();
  const asset = a.assetId ? s.project.assets.find((x) => x.id === a.assetId) : undefined;
  const up = (fn: (x: Annotation) => void, label = 'style') => s.updateAnnotation(a.id, fn, label);
  const L = a.locked;
  const box = a.kind !== 'polygon' && a.kind !== 'line' && a.kind !== 'arrow';
  const filled = a.kind === 'rect' || a.kind === 'ellipse' || a.kind === 'polygon';
  return (
    <>
      <Section title={TITLE[a.kind]} right={<span className="chip">decoration</span>}>
        <p className="text-[11.5px] text-[var(--ink-2)] mb-3">Not counted as floor space, equipment or capacity, and ignored by clash checks.</p>
        {a.kind === 'text' && (
          <div className="mb-2"><Field label="Text"><Txt area value={a.text ?? ''} onChange={(v) => up((x) => void (x.text = v), 'text')} /></Field></div>
        )}
        <div className="grid grid-cols-2 gap-2">
          <Field label={box ? 'X (centre)' : 'X'}><Num value={a.x} onChange={(v) => v !== undefined && up((x) => void (x.x = v), 'move')} unit="m" disabled={L} /></Field>
          <Field label={box ? 'Y (centre)' : 'Y'}><Num value={a.y} onChange={(v) => v !== undefined && up((x) => void (x.y = v), 'move')} unit="m" disabled={L} /></Field>
          {box && (
            <>
              <Field label="Width"><Num value={a.width} onChange={(v) => v && up((x) => {
                if (x.kind === 'logo') x.height = (x.height * v) / x.width;
                x.width = v;
              }, 'size')} unit="m" min={0.05} disabled={L} /></Field>
              <Field label="Height"><Num value={a.height} onChange={(v) => v && up((x) => {
                if (x.kind === 'logo') x.width = (x.width * v) / x.height;
                x.height = v;
              }, 'size')} unit="m" min={0.05} disabled={L} /></Field>
            </>
          )}
          <Field label="Rotation"><Num value={a.rotation} onChange={(v) => v !== undefined && up((x) => void (x.rotation = ((v % 360) + 360) % 360), 'rotate')} unit="°" step={15} disabled={L} /></Field>
          <Field label="Opacity"><Num value={Math.round(a.opacity * 100)} onChange={(v) => v !== undefined && up((x) => void (x.opacity = Math.min(1, Math.max(0.05, v / 100))))} unit="%" min={5} max={100} step={5} dp={0} /></Field>
        </div>
        {a.kind === 'logo' && <p className="text-[11.5px] text-[var(--ink-2)] mt-2">Width and height stay in the logo’s proportions{asset ? ` (${asset.width} × ${asset.height} px)` : ''}.</p>}
      </Section>

      {(filled || a.kind === 'line' || a.kind === 'arrow') && (
        <Section title="Style">
          <div className="grid grid-cols-2 gap-2">
            {filled && <ColourField label="Fill" value={a.fill} onChange={(v) => up((x) => void (x.fill = v))} allowNone start="#e8f0fb" />}
            <ColourField label={filled ? 'Outline' : 'Colour'} value={a.stroke} onChange={(v) => up((x) => void (x.stroke = v))} allowNone={filled} />
            <Field label={filled ? 'Outline width' : 'Line width'}><Num value={a.strokeWidth} onChange={(v) => v !== undefined && up((x) => void (x.strokeWidth = Math.max(0, v)))} unit="m" min={0} step={0.02} /></Field>
            {a.kind === 'rect' && <Field label="Corner radius"><Num value={a.cornerRadius ?? 0} onChange={(v) => up((x) => void (x.cornerRadius = Math.max(0, v ?? 0)))} unit="m" min={0} step={0.1} /></Field>}
          </div>
        </Section>
      )}

      {a.kind === 'text' && (
        <Section title="Text style">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Text height"><Num value={a.fontSize} onChange={(v) => v && up((x) => void (x.fontSize = v))} unit="m" min={0.05} step={0.1} /></Field>
            <ColourField label="Colour" value={a.textColor ?? '#1d1d1f'} onChange={(v) => up((x) => void (x.textColor = v))} />
            <ColourField label="Background" value={a.background || 'transparent'} onChange={(v) => up((x) => void (x.background = v === 'transparent' ? '' : v))} allowNone start="#ffffff" />
            <Field label="Alignment">
              <div className="seg w-full" role="group" aria-label="Alignment">
                {(['left', 'center', 'right'] as const).map((al) => (
                  <button key={al} className="flex-1 !px-1" aria-pressed={(a.align ?? 'center') === al} onClick={() => up((x) => void (x.align = al))}>{al === 'center' ? 'Centre' : al === 'left' ? 'Left' : 'Right'}</button>
                ))}
              </div>
            </Field>
          </div>
        </Section>
      )}

      {a.kind === 'logo' && (
        <Section title="Logo colour and placement">
          <div className="seg w-full mb-2" role="group" aria-label="Logo colour">
            <button className="flex-1" aria-pressed={(a.logoMode ?? 'original') === 'original'} onClick={() => up((x) => void (x.logoMode = 'original'))}>Original colours</button>
            <button className="flex-1" aria-pressed={a.logoMode === 'tint'} onClick={() => up((x) => void (x.logoMode = 'tint'))}>Tint</button>
          </div>
          {a.logoMode === 'tint' && <div className="mb-2"><ColourField label="Tint colour" value={a.tint ?? '#1d1d1f'} onChange={(v) => up((x) => void (x.tint = v))} /></div>}
          <div className="seg w-full mb-2" role="group" aria-label="Placement in 3D">
            <button className="flex-1" aria-pressed={(a.placement ?? 'floor') === 'floor'} onClick={() => up((x) => void (x.placement = 'floor'))}>On the floor</button>
            <button className="flex-1" aria-pressed={a.placement === 'wall'} onClick={() => up((x) => void (x.placement = 'wall'))}>On a wall</button>
          </div>
          {a.placement === 'wall' && (
            <>
              <Field label="Height of bottom edge"><Num value={a.elevation ?? 3} onChange={(v) => v !== undefined && up((x) => void (x.elevation = Math.max(0, v)))} unit="m" min={0} step={0.5} /></Field>
              <p className="text-[11.5px] text-[var(--ink-2)] mt-1">In 3D the logo is mounted on the outside of the building wall nearest to it.</p>
            </>
          )}
        </Section>
      )}

      <Section title="Arrange">
        <div className="flex flex-wrap gap-1.5">
          <button className="btn btn-sm" onClick={() => s.reorderAnnotation(a.id, 'front')} title="Bring to front"><Icon name="forward" size={14} /> Front</button>
          <button className="btn btn-sm" onClick={() => s.reorderAnnotation(a.id, 'up')}>Forward</button>
          <button className="btn btn-sm" onClick={() => s.reorderAnnotation(a.id, 'down')}>Backward</button>
          <button className="btn btn-sm" onClick={() => s.reorderAnnotation(a.id, 'back')} title="Send to back"><Icon name="backward" size={14} /> Back</button>
        </div>
        <div className="flex flex-wrap gap-1.5 mt-2">
          <button className="btn btn-sm" onClick={s.toggleLockSelection}>{L ? 'Unlock' : 'Lock'}</button>
          <button className="btn btn-sm" onClick={s.duplicateSelection}>Duplicate</button>
          <button className="btn btn-sm" style={{ color: 'var(--err)' }} onClick={s.deleteSelection} disabled={L}>Delete</button>
        </div>
      </Section>
    </>
  );
}

function ColourField({ label, value, onChange, allowNone, start = '#1d1d1f' }: { label: string; value: string; onChange: (v: string) => void; allowNone?: boolean; start?: string }) {
  const none = !value || value === 'transparent';
  return (
    <Field label={label}>
      <div className="flex items-center gap-1.5">
        <input type="color" className="h-[26px] w-9 rounded-md border-0 p-0 bg-transparent" value={none ? '#ffffff' : value.slice(0, 7)} onChange={(e) => onChange(e.target.value)} aria-label={label} />
        {allowNone && (
          <button className={`btn btn-sm ${none ? 'btn-on' : ''}`} onClick={() => onChange(none ? start : 'transparent')}>{none ? 'Add colour' : 'No colour'}</button>
        )}
      </div>
    </Field>
  );
}
