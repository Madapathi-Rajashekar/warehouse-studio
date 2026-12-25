'use client';
import { useRef, useState } from 'react';
import { useStore } from '@/store/project';
import * as storage from '@/lib/io/storage';
import { normaliseProject, uid } from '@/lib/model/factory';
import { demoProject } from '@/lib/model/demo';
import { exportJSON, exportPNG, exportSVG, export3DSnapshot, exportMeasurementsCSV, exportExcel, printPlan } from '@/lib/io/exporters';
import { capture3D, toDesign } from '@/lib/io/capture';
import { PRODUCT } from '@/config';
import { Modal } from './ui';
import Icon from './Icon';
import Logo from './Logo';
import { Menu, MenuItem, MenuSep } from './Menu';
import { askConfirm, askText, toast } from './Dialogs';

export default function TopBar({ onNew, onInputs }: { onNew: () => void; onInputs: () => void }) {
  const s = useStore();
  const p = s.project;
  const [printScale, setPrintScale] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const others = storage.listProjects().filter((m) => m.id !== p.id);
  const versions = storage.listVersions(p.id);

  const run = async (fn: () => unknown) => { try { await fn(); } catch (e) { toast((e as Error).message); } };
  const open = (data: ReturnType<typeof demoProject>) => { useStore.getState().saveNow(); s.loadProject(data); useStore.getState().saveNow(); };
  const report = () => run(async () => {
    if (busy) return;
    setBusy(true);
    try {
      const [{ buildReport }, picture] = [await import('@/lib/io/report'), await capture3D().catch(() => undefined)];
      const { download, slug } = await import('@/lib/io/exporters');
      const project = useStore.getState().project;
      download(`${slug(project.name)}-report.pdf`, new Blob([(await buildReport(project, picture)) as BlobPart], { type: 'application/pdf' }));
      toast('Report saved to your downloads.');
    } finally { setBusy(false); }
  });

  return (
    <header className="h-16 shrink-0 flex items-center gap-1.5 pl-4 pr-3 max-md:pl-2 max-md:h-14 no-print">
      <span className="flex items-center gap-2.5 w-[250px] max-lg:w-auto max-lg:pr-1 shrink-0" title={PRODUCT.name}>
        <Logo />
        <span className="text-[17px] font-bold tracking-[-0.02em] whitespace-nowrap max-lg:whitespace-normal max-lg:w-[82px] max-lg:text-[14px] max-lg:leading-[1.15] max-sm:sr-only">{PRODUCT.name}</span>
      </span>

      <Menu className="btn btn-ghost max-w-[280px] max-sm:max-w-[38vw] !text-[15px]" button={<><span className="truncate">{p.name}</span><Icon name="down" size={16} /></>}>
        <MenuItem onClick={onNew}>New warehouse</MenuItem>
        <MenuItem onClick={() => open(demoProject())}>Open the demo warehouse</MenuItem>
        <MenuItem onClick={() => file.current?.click()}>Open a file</MenuItem>
        <MenuSep />
        <MenuItem onClick={() => run(async () => { const n = await askText('Rename warehouse', p.name, 'Rename'); if (n) s.commit('rename', (d) => void (d.name = n)); })}>Rename</MenuItem>
        <MenuItem onClick={() => open({ ...structuredClone(p), id: uid('prj'), name: `${p.name} (copy)`, createdAt: new Date().toISOString() })}>Make a copy</MenuItem>
        <MenuItem onClick={() => run(async () => { const n = await askText('Save a version', new Date().toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }), 'Save version'); if (n) { storage.saveVersion(p, n); toast('Version saved.'); } })}>Save a version</MenuItem>
        <MenuItem danger onClick={() => run(async () => { if (await askConfirm('Delete this warehouse?', `“${p.name}” and its saved versions will be removed from this browser. This cannot be undone.`, 'Delete', true)) { storage.deleteProject(p.id); onNew(); } })}>Delete</MenuItem>
        {!!versions.length && <MenuSep label="Go back to a version" />}
        {versions.slice(0, 6).map((v) => <MenuItem key={v.id} onClick={() => { s.commit('restore version', (d) => Object.assign(d, structuredClone(v.data), { id: p.id })); toast(`Restored “${v.label}”. Undo brings your changes back.`); }}>{v.label}</MenuItem>)}
        {!!others.length && <MenuSep label="Your other warehouses" />}
        {others.slice(0, 8).map((m) => <MenuItem key={m.id} onClick={() => { const q = storage.loadProject(m.id); if (q) open(q); }}>{m.name}</MenuItem>)}
      </Menu>
      <span className="text-[12.5px] text-[var(--ink-2)] max-lg:hidden" role="status">{s.dirty ? 'Saving…' : 'Saved in this browser'}</span>

      <span className="flex-1" />
      <button className="icon-btn max-sm:hidden" disabled={!s.past.length} onClick={s.undo} title="Undo (⌘Z)" aria-label="Undo"><Icon name="undo" size={19} /></button>
      <button className="icon-btn max-sm:hidden" disabled={!s.future.length} onClick={s.redo} title="Redo (⇧⌘Z)" aria-label="Redo"><Icon name="redo" size={19} /></button>
      <button className="btn btn-ghost max-lg:!px-2.5" onClick={onInputs} aria-label="Assumptions" title="Assumptions"><Icon name="tune" size={18} /><span className="max-lg:hidden">Assumptions</span></button>
      <Menu right className="btn max-md:!px-2.5" label="Export" button={<><Icon name="download" size={17} /><span className="max-md:hidden">Export</span></>}>
        <MenuItem onClick={report}>Report (PDF)</MenuItem>
        <MenuItem onClick={() => run(() => exportExcel(p))}>Figures (Excel)</MenuItem>
        <MenuItem onClick={() => run(() => exportMeasurementsCSV(p))}>Measurements (CSV)</MenuItem>
        <MenuSep />
        <MenuItem onClick={() => run(async () => { await toDesign('2d'); await exportPNG(p); })}>Floor plan (PNG)</MenuItem>
        <MenuItem onClick={() => run(() => exportSVG(p))}>Floor plan (SVG)</MenuItem>
        <MenuItem onClick={() => setPrintScale(200)}>Floor plan, printed to scale</MenuItem>
        <MenuItem onClick={() => run(async () => { if (s.screen !== 'design' || s.view === '2d') await toDesign('persp'); await export3DSnapshot(p); })}>3D picture (PNG)</MenuItem>
        <MenuSep />
        <MenuItem onClick={() => run(() => exportJSON(p))}>Warehouse file, to open on another device</MenuItem>
      </Menu>
      <button className="btn btn-accent max-sm:hidden" onClick={report} disabled={busy}>{busy ? 'Preparing…' : 'Export report'}</button>

      <input ref={file} type="file" accept=".json,application/json" hidden onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (f) void run(async () => {
          let raw: unknown;
          try { raw = JSON.parse(await f.text()); } catch { throw new Error('This file is not a warehouse plan. Choose a file exported from here.'); }
          const data = normaliseProject(raw as never);
          if (storage.loadProject(data.id)) data.id = uid('prj'); // never overwrite an existing one
          open(data);
        });
      }} />
      {printScale !== null && (
        <Modal title="Print the floor plan to scale" onClose={() => setPrintScale(null)}>
          <div className="px-6 pb-6 flex flex-col gap-4">
            <p className="text-[var(--ink-2)]">Print at 100% with “fit to page” off, so distances on paper match the scale.</p>
            <div className="seg self-start">{[100, 200, 250, 500, 1000].map((d) => <button key={d} aria-pressed={printScale === d} onClick={() => setPrintScale(d)}>1:{d}</button>)}</div>
            <button className="btn btn-accent self-end" onClick={() => run(() => { printPlan(p, printScale); setPrintScale(null); })}>Open print view</button>
          </div>
        </Modal>
      )}
    </header>
  );
}
