'use client';
import { useState } from 'react';
import { useStore } from '@/store/project';
import { newProject } from '@/lib/model/factory';
import { demoProject } from '@/lib/model/demo';
import * as storage from '@/lib/io/storage';
import type { Project } from '@/lib/model/types';
import { Field, Modal, Num, Txt } from './ui';
import { fmt } from '@/lib/format';

export default function Welcome({ onClose }: { onClose: () => void }) {
  const [name, setName] = useState('My warehouse');
  const [L, setL] = useState<number | undefined>(80);
  const [W, setW] = useState<number | undefined>(50);
  const [H, setH] = useState<number | undefined>(10);
  const projects = storage.listProjects();
  const start = (p: Project, view: '2d' | 'persp') => {
    const s = useStore.getState();
    if (projects.some((x) => x.id === s.project.id)) s.saveNow();
    s.loadProject(p);
    s.setScreen('design');
    s.setView(view);
    s.setPanels({ leftOpen: window.innerWidth >= 900 });
    useStore.getState().saveNow();
    onClose();
  };
  return (
    <Modal title="New warehouse" onClose={onClose}>
      <form className="px-6 pb-6 flex flex-col gap-4" onSubmit={(e) => {
        e.preventDefault();
        if (!L || !W || !H) return;
        const p = newProject({ name: name.trim() || 'My warehouse', length: L, width: W, clearHeight: H });
        p.building.dimSource = 'user';
        start(p, '2d');
      }}>
        <Field label="Name"><Txt value={name} onChange={setName} /></Field>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Length inside"><Num value={L} onChange={setL} min={1} max={2000} step={1} unit="m" /></Field>
          <Field label="Width inside"><Num value={W} onChange={setW} min={1} max={2000} step={1} unit="m" /></Field>
          <Field label="Clear height"><Num value={H} onChange={setH} min={2} max={60} step={0.5} unit="m" /></Field>
        </div>
        <p className="text-[var(--ink-2)]">{L && W ? `${fmt(L * W, 0)} m² of floor. ` : ''}You can redraw the building in another shape later.</p>
        <div className="flex flex-wrap justify-between gap-2">
          <button type="button" className="btn" onClick={() => start(demoProject(), 'persp')}>Open the demo</button>
          <button type="submit" className="btn btn-accent" disabled={!L || !W || !H}>Create warehouse</button>
        </div>
        {!!projects.length && (
          <div className="border-t pt-4" style={{ borderColor: 'var(--line)' }}>
            <div className="sec mb-2">In this browser</div>
            <div className="flex flex-col max-h-44 overflow-auto scroll-thin -mx-3">
              {projects.map((m) => (
                <button key={m.id} type="button" className="flex justify-between gap-3 px-3 py-2 rounded-[var(--r-xs)] hover:bg-[var(--surface-1)] text-left" onClick={() => { const p = storage.loadProject(m.id); if (p) start(p, 'persp'); }}>
                  <span className="truncate font-medium">{m.name}</span><span className="text-[var(--ink-2)] shrink-0">{new Date(m.updatedAt).toLocaleDateString('en-GB')}</span>
                </button>
              ))}
            </div>
          </div>
        )}
      </form>
    </Modal>
  );
}
