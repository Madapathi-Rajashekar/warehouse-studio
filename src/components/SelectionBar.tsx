'use client';
import { useStore, expandGroups } from '@/store/project';
import { catalogEntry } from '@/lib/model/catalog';
import Icon from './Icon';
import { useLibrary } from '@/store/library';

/** Compact actions for whatever is selected, floating at the bottom of the canvas. */
export default function SelectionBar() {
  const s = useStore();
  const sel = s.selection.filter((r) => r.kind !== 'building' && r.kind !== 'note');
  if (!sel.length || s.tool !== 'select') return null;
  const p = s.project;
  const all = expandGroups(p, sel);
  const items = p.items.filter((i) => all.some((r) => r.id === i.id));
  const group = items[0]?.groupId ? p.groups.find((g) => g.id === items[0].groupId) : undefined;
  const oneGroup = !!group && items.every((i) => i.groupId === group.id);
  const single = sel.length === 1 ? sel[0] : undefined;
  const singleItem = single?.kind === 'item' && !oneGroup ? p.items.find((i) => i.id === single.id) : undefined;
  const ann = single?.kind === 'annotation' ? p.annotations.find((a) => a.id === single.id) : undefined;
  const ids = new Set(all.map((r) => r.id));
  const lockables = [...items, ...p.annotations, ...p.zones, ...p.walls].filter((e) => ids.has(e.id));
  // Same rule as the store's toggle: Unlock only when everything selected is locked.
  const locked = lockables.length > 0 && lockables.every((e) => e.locked);
  const label = oneGroup ? group!.name : singleItem ? singleItem.name : ann ? 'Decoration' : single?.kind === 'zone' ? p.zones.find((z) => z.id === single.id)?.name : single?.kind === 'wall' ? 'Wall' : `${all.length} selected`;

  const B = ({ icon, text, onClick, danger, disabled, title }: { icon: string; text: string; onClick: () => void; danger?: boolean; disabled?: boolean; title?: string }) => (
    <button className="flex items-center gap-1.5 h-[30px] px-2.5 rounded-full hover:bg-[var(--surface-2)] text-[12.5px] font-medium whitespace-nowrap shrink-0 disabled:opacity-35" style={{ color: danger ? 'var(--err)' : undefined }} onClick={onClick} disabled={disabled} title={title ?? text} aria-label={text}>
      <Icon name={icon} size={15} stroke={1.7} />
      <span className="@max-[780px]:sr-only">{text}</span>
    </button>
  );
  const reveal = () => s.reveal('properties');
  // Sits a row above the plan HUD (Fit, scale) unless the canvas is wide enough for both side by side.
  return (
    <div className="absolute bottom-[52px] @min-[80rem]:bottom-3 left-1/2 -translate-x-1/2 z-10 float flex items-center gap-0.5 p-1 no-print max-w-[calc(100%-24px)] overflow-x-auto" role="toolbar" aria-label="Selection">
      <button className="px-2.5 text-[12.5px] font-semibold max-w-[200px] shrink-0 truncate hover:underline" onClick={reveal} title={`${label}: show details`}>{label}</button>
      <span className="w-px h-5 mx-0.5 shrink-0" style={{ background: 'var(--line-strong)' }} />
      {(singleItem && !catalogEntry(singleItem.type)?.onWall) && <B icon="grid" text="Bulk layout" title="Place many in rows and columns" onClick={() => { s.setBulkRequest(singleItem.id); reveal(); }} disabled={locked} />}
      {oneGroup && <B icon="grid" text="Arrangement" title="Change quantity, spacing and aisles" onClick={reveal} />}
      <B icon="clipboard" text="Copy" title="Copy (⌘C). Paste with ⌘V, in place with ⇧⌘V, also into another layout" onClick={s.copySelection} />
      <B icon="copy" text="Duplicate" title="Duplicate (⌘D)" onClick={s.duplicateSelection} />
      {!ann && <B icon="save" text="Save" title="Keep this in My library to reuse in any layout" onClick={() => useLibrary.getState().setSaving(true)} />}
      <B icon="rotate" text="Rotate" title="Rotate 90° (R)" onClick={() => s.rotateSelection(90)} disabled={locked} />
      <B icon="lock" text={locked ? 'Unlock' : 'Lock'} title="Lock or unlock (L)" onClick={s.toggleLockSelection} />
      {ann && <B icon="forward" text="To front" onClick={() => s.reorderAnnotation(ann.id, 'front')} />}
      {ann && <B icon="backward" text="To back" onClick={() => s.reorderAnnotation(ann.id, 'back')} />}
      {oneGroup && <B icon="ungroup" text="Ungroup" title="Keep the objects, drop the arrangement (⇧⌘G)" onClick={s.ungroupSelection} />}
      {!oneGroup && sel.length > 1 && <B icon="grid" text="Group" title="Group (⌘G)" onClick={s.groupSelection} />}
      <B icon="trash" text="Delete" title="Delete (⌫)" onClick={s.deleteSelection} danger disabled={locked} />
    </div>
  );
}
