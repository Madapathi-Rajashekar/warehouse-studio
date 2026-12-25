'use client';
import { useEffect, useMemo, useState } from 'react';
import { useStore, expandGroups } from '@/store/project';
import { useLibrary } from '@/store/library';
import { makeAsset } from '@/lib/model/library';
import { Field, Modal } from '../ui';
import AssetThumb from './AssetThumb';

/** “Save to library”: names the current selection and keeps it in My library for every layout. */
export default function SaveToLibrary() {
  const open = useLibrary((s) => s.saving);
  const close = () => useLibrary.getState().setSaving(false);
  const project = useStore((s) => s.project);
  const selection = useStore((s) => s.selection);
  const draft = useMemo(() => (open ? makeAsset(project, expandGroups(project, selection), '') : undefined), [open, project, selection]);
  const [name, setName] = useState('');
  useEffect(() => { if (open && draft) setName(draft.name); }, [open]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!open) return null;

  const skipped = selection.filter((r) => r.kind === 'annotation' || r.kind === 'note').length;
  const parts = draft ? [
    draft.items.length && `${draft.items.length} ${draft.items.length === 1 ? 'object' : 'objects'}`,
    draft.walls.length && `${draft.walls.length} ${draft.walls.length === 1 ? 'wall' : 'walls'}`,
    draft.zones.length && `${draft.zones.length} ${draft.zones.length === 1 ? 'zone' : 'zones'}`,
  ].filter(Boolean).join(', ') : '';
  const save = () => {
    if (!draft) return;
    useLibrary.getState().addAsset({ ...draft, name: name.trim() || draft.name });
    useStore.getState().setLeftTab('mine');
    useStore.getState().setPanels({ leftOpen: true });
    close();
  };

  return (
    <Modal title="Save to My library" onClose={close}>
      {draft ? (
        <form className="p-4 flex flex-col gap-3" onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className="flex gap-3 items-center">
            <div className="tile-pic w-[120px] shrink-0"><AssetThumb asset={draft} /></div>
            <div className="text-[13px] flex flex-col gap-0.5">
              <span className="font-medium">{parts}</span>
              <span className="text-[var(--ink-2)]">{draft.size.length} × {draft.size.width} m overall</span>
            </div>
          </div>
          <Field label="Name"><input className="inp" value={name} onChange={(e) => setName(e.target.value)} autoFocus /></Field>
          <p className="text-[12px] text-[var(--ink-2)]">
            Sizes, clearances, colours and notes are kept, along with how the parts sit relative to each other.
            It appears under My library in every layout in this browser.
            {skipped ? ' Shapes, text and notes in the selection are not saved.' : ''}
          </p>
          <div className="flex justify-end gap-2">
            <button type="button" className="btn" onClick={close}>Cancel</button>
            <button type="submit" className="btn btn-accent">Save to library</button>
          </div>
        </form>
      ) : (
        <div className="p-4 text-[13px] flex flex-col gap-3">
          <p>Select one or more objects, walls or zones on the plan first, then choose Save to library.</p>
          <div className="flex justify-end"><button className="btn" onClick={close}>Close</button></div>
        </div>
      )}
    </Modal>
  );
}
