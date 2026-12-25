'use client';
import { useState } from 'react';
import { useStore, type Tool, type ViewMode } from '@/store/project';
import { Menu, MenuItem } from './Menu';
import { toast } from './Dialogs';
import type { PlanSettings } from '@/lib/model/types';
import { exportRefs } from '@/lib/io/exportRefs';
import Icon from './Icon';
import { useTour } from './view3d/Live';
import { canRecord, recordTour } from './view3d/recordTour';

const TOOLS: { t: Tool; icon: string; label: string; key: string }[] = [
  { t: 'select', icon: 'select', label: 'Select and move', key: 'V' },
  { t: 'pan', icon: 'pan', label: 'Move around the plan', key: 'H' },
  { t: 'rect-zone', icon: 'zone', label: 'Draw a zone', key: 'Z' },
  { t: 'wall', icon: 'wall', label: 'Draw a wall', key: 'W' },
  { t: 'measure', icon: 'measure', label: 'Measure a distance', key: 'M' },
  { t: 'note', icon: 'note', label: 'Pin a note', key: 'N' },
];

const LAYERS: { k: keyof PlanSettings; label: string; only?: '2d' | '3d' }[] = [
  { k: 'showZones', label: 'Zones' },
  { k: 'showItems', label: 'Equipment' },
  { k: 'showLabels', label: 'Labels' },
  { k: 'showWalls', label: 'Walls' },
  { k: 'showRoof', label: 'Roof', only: '3d' },
  { k: 'showDimensions', label: 'Dimensions', only: '2d' },
  { k: 'showClearances', label: 'Clearance areas' },
  { k: 'showGrid', label: 'Grid' },
  { k: 'snap', label: 'Snap to grid', only: '2d' },
  { k: 'showSite', label: 'Yard and trees', only: '3d' },
  { k: 'showLife', label: 'People and moving vehicles', only: '3d' },
];

/** Floating controls over the plan and 3D view. */
export default function CanvasControls() {
  const view = useStore((s) => s.view);
  const tool = useStore((s) => s.tool);
  const setTool = useStore((s) => s.setTool);
  const setView = useStore((s) => s.setView);
  const is3d = view !== '2d';
  const tourOn = useTour((t) => t.status !== 'off');
  const recording = useTour((t) => t.recording);
  const startTour = () => {
    setView('persp');
    // Let the perspective camera mount before the tour takes it over.
    setTimeout(() => useTour.getState().play(), 150);
  };

  const leftOpen = useStore((s) => s.leftOpen && !s.focus);
  const setPanels = useStore((s) => s.setPanels);
  const record = async () => {
    if (!canRecord()) return toast('This browser cannot record video. Try a recent Chrome, Edge or Safari.');
    if ((await recordTour(useStore.getState().project.name, startTour)) === 'unsupported') toast('Recording did not start. Open the 3D view and try again.');
  };
  return (
    <>
      <div className="absolute top-3 left-3 right-3 z-10 flex items-start gap-2 no-print pointer-events-none [&>*]:pointer-events-auto">
        {!leftOpen && <button className="btn float !border-0 !h-9 shrink-0" onClick={() => setPanels({ leftOpen: true, focus: false })}><Icon name="plus" size={17} /><span className="sr-only @[560px]:not-sr-only">Library</span></button>}
        <div className="seg float shrink-0" role="group" aria-label="View">
          <button aria-pressed={!is3d} onClick={() => setView('2d')} title="Floor plan (1)">2D plan</button>
          <button aria-pressed={is3d} onClick={() => !is3d && setView('persp')} title="3D view (3)">3D view</button>
        </div>
        {is3d && (
          <div className="seg float hidden @[790px]:flex shrink-0" role="group" aria-label="Camera">
            {CAMERAS.map((c) => <button key={c.v} aria-pressed={view === c.v} onClick={() => setView(c.v)} title={c.title}>{c.label}</button>)}
          </div>
        )}
        {recording && <span className="float px-3.5 h-9 inline-flex items-center gap-2 text-[13px] font-semibold" role="status"><span className="w-2 h-2 rounded-full bg-[var(--err)]" />Recording. It saves when the tour ends.</span>}
        <span className="flex-1 !pointer-events-none" />
        {is3d && <button className="icon-btn float shrink-0" onClick={() => exportRefs.reset3d?.()} title="Reset the camera" aria-label="Reset the camera"><Icon name="fit" size={18} /></button>}
        {is3d && (tourOn
          ? <button className="btn float !border-0 !h-9" onClick={() => useTour.getState().stop()}><Icon name="close" size={15} />Stop tour</button>
          : <Menu right className="btn float !border-0 !h-9 shrink-0" label="Tour and cameras" button={<><Icon name="play" size={15} /><span className="sr-only @[880px]:not-sr-only">Tour</span></>}>
              <div className="@[790px]:hidden">{CAMERAS.map((c) => <MenuItem key={c.v} onClick={() => setView(c.v)}>{c.label}</MenuItem>)}</div>
              <MenuItem onClick={startTour}>Play the guided tour</MenuItem>
              <MenuItem onClick={record}>Record it as a video</MenuItem>
            </Menu>)}
        <ViewOptions is3d={is3d} />
      </div>
      {!is3d && (
        <div className="float absolute left-3 top-[60px] z-10 flex flex-col p-1 gap-0.5 no-print" role="toolbar" aria-label="Plan tools" style={{ borderRadius: 22 }}>
          {TOOLS.map((t) => (
            <button key={t.t} className="icon-btn" aria-pressed={tool === t.t || (t.t === 'rect-zone' && tool === 'poly-zone')} onClick={() => setTool(t.t)} title={`${t.label} (${t.key})`} aria-label={t.label}><Icon name={t.icon} size={19} /></button>
          ))}
        </div>
      )}
    </>
  );
}

const CAMERAS: { v: ViewMode; label: string; title: string }[] = [
  { v: 'persp', label: 'Overview', title: 'Look into the building from outside (3)' },
  { v: 'inside', label: 'Inside', title: 'Stand on the warehouse floor (5)' },
  { v: 'iso', label: 'Isometric', title: 'No perspective, for diagrams (2)' },
  { v: 'top', label: 'From above', title: 'Straight down (4)' },
];

function ViewOptions({ is3d }: { is3d: boolean }) {
  const [open, setOpen] = useState(false);
  const settings = useStore((s) => s.project.settings);
  const setSetting = useStore((s) => s.setSetting);
  return (
    <div className="relative shrink-0">
      <button className="float icon-btn" aria-expanded={open} onClick={() => setOpen((v) => !v)} title="What to show" aria-label="What to show"><Icon name="layers" size={18} /></button>
      {open && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setOpen(false)} />
          <div className="sheet rounded-[var(--r-md)] absolute right-0 mt-2 z-20 w-[250px] py-2">
            <div className="px-4 pb-1 pt-1 text-[12px] font-semibold text-[var(--ink-2)]">Show</div>
            {LAYERS.filter((l) => !l.only || (l.only === '3d') === is3d).map((l) => (
              <label key={l.k} className="flex items-center gap-3 px-4 py-1.5 hover:bg-[var(--panel-2)] cursor-pointer text-[13.5px]">
                <input type="checkbox" className="w-4 h-4 accent-[var(--accent)]" checked={l.k === 'showSite' || l.k === 'showLife' ? settings[l.k] !== false : !!settings[l.k]} onChange={(e) => setSetting(l.k, e.target.checked as never)} /> {l.label}
              </label>
            ))}
            {!is3d && (
              <label className="px-4 pt-2 pb-1 flex items-center justify-between gap-2 text-[13.5px]">
                Grid spacing
                <select className="inp" style={{ width: 88 }} value={settings.gridSize} onChange={(e) => setSetting('gridSize', Number(e.target.value))}>
                  {[0.05, 0.1, 0.25, 0.5, 1, 2, 5].map((g) => <option key={g} value={g}>{g} m</option>)}
                </select>
              </label>
            )}
          </div>
        </>
      )}
    </div>
  );
}
