'use client';
import { useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useStore, restoreClipboard, type Screen } from '@/store/project';
import { useLibrary } from '@/store/library';
import { useDerived } from '@/store/derived';
import { demoProject } from '@/lib/model/demo';
import * as storage from '@/lib/io/storage';
import { fmt, pct } from '@/lib/format';
import TopBar from './TopBar';
import LeftPanel from './LeftPanel';
import SideSheet from './SideSheet';
import Welcome from './Welcome';
import CanvasControls from './CanvasControls';
import SelectionBar from './SelectionBar';
import SaveToLibrary from './library/SaveToLibrary';
import ThumbBaker from './library/ThumbBaker';
import Dialogs from './Dialogs';
import Icon from './Icon';
import { eur2 } from './screens/kit';
import InputsDialog from './screens/InputsDialog';
import CapacityScreen from './screens/CapacityScreen';
import WorkforceScreen from './screens/WorkforceScreen';
import SimulateScreen from './screens/SimulateScreen';
import FinanceScreen from './screens/FinanceScreen';
import CompareScreen from './screens/CompareScreen';

function Loading() {
  return <p className="absolute inset-0 grid place-items-center text-[var(--ink-2)]" role="status">Opening the warehouse…</p>;
}
const Plan2D = dynamic(() => import('./plan2d/Plan2D'), { ssr: false, loading: Loading });
const Scene3D = dynamic(() => import('./view3d/Scene3D'), { ssr: false, loading: Loading });

const SCREENS: { id: Screen; label: string }[] = [
  { id: 'design', label: 'Design' }, { id: 'capacity', label: 'Capacity' }, { id: 'workforce', label: 'Workforce' },
  { id: 'simulate', label: 'Simulate' }, { id: 'finance', label: 'Finance' }, { id: 'compare', label: 'Compare' },
];

export default function App() {
  const screen = useStore((s) => s.screen);
  const setScreen = useStore((s) => s.setScreen);
  const setPanels = useStore((s) => s.setPanels);
  const [welcome, setWelcome] = useState(false);
  const [inputs, setInputs] = useState(false);
  const [ready, setReady] = useState(false);

  // Open the last warehouse, or the demo on a first visit.
  useEffect(() => {
    const id = storage.currentId();
    const s = useStore.getState();
    s.loadProject((id && storage.loadProject(id)) || demoProject());
    if (!id) s.saveNow();
    useLibrary.getState().hydrate();
    restoreClipboard();
    setPanels({ leftOpen: window.innerWidth >= 900, rightOpen: false });
    setReady(true);
    // On phones the library closes after you place something, so you can see where it went.
    const placed = () => window.innerWidth < 768 && useStore.getState().setPanels({ leftOpen: false });
    window.addEventListener('plan:placed', placed);
    return () => window.removeEventListener('plan:placed', placed);
  }, [setPanels]);

  // Save shortly after each change, and when the page closes.
  const t = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    const flush = () => { if (useStore.getState().dirty) useStore.getState().saveNow(); };
    const unsub = useStore.subscribe((s, prev) => {
      if (s.dirty && (s.project !== prev.project || !prev.dirty)) {
        if (t.current) clearTimeout(t.current);
        t.current = setTimeout(flush, 700);
      }
      // The details sheet follows the selection.
      if (s.selection !== prev.selection && !s.focus) {
        if (s.selection.length && window.innerWidth >= 900) { if (!s.rightOpen || s.rightTab === 'space') s.setPanels({ rightOpen: true }); if (s.rightTab === 'space') s.setRightTab('properties'); }
        else if (!s.selection.length && s.rightOpen && s.rightTab === 'properties') s.setPanels({ rightOpen: false });
      }
    });
    window.addEventListener('beforeunload', flush);
    window.addEventListener('pagehide', flush);
    document.addEventListener('visibilitychange', flush);
    return () => {
      unsub();
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('pagehide', flush);
      document.removeEventListener('visibilitychange', flush);
    };
  }, []);
  useShortcuts();
  useEffect(() => {
    // Development aid: inspect the store from the browser console.
    if (process.env.NODE_ENV === 'development') (window as unknown as { __planStore?: typeof useStore }).__planStore = useStore;
  }, []);

  if (!ready) return null;
  const open = () => setInputs(true);
  return (
    <div className="h-dvh flex flex-col overflow-hidden">
      <TopBar onNew={() => setWelcome(true)} onInputs={open} />
      <div className="flex-1 flex min-h-0 max-md:pb-[58px]">
        <nav className="rail no-print" aria-label="Screens">
          {SCREENS.map((x) => (
            <button key={x.id} className="rail-item" aria-current={screen === x.id ? 'page' : undefined} onClick={() => setScreen(x.id)}>
              <span className="pill"><Icon name={x.id} size={21} stroke={1.7} /></span>{x.label}
            </button>
          ))}
        </nav>
        {screen === 'design' ? <Design /> : (
          <main className="flex-1 min-w-0 overflow-y-auto scroll-thin" key={screen}>
            {screen === 'capacity' && <CapacityScreen onInputs={open} />}
            {screen === 'workforce' && <WorkforceScreen onInputs={open} />}
            {screen === 'simulate' && <SimulateScreen />}
            {screen === 'finance' && <FinanceScreen onInputs={open} />}
            {screen === 'compare' && <CompareScreen />}
          </main>
        )}
      </div>
      {welcome && <Welcome onClose={() => setWelcome(false)} />}
      {inputs && <InputsDialog onClose={() => setInputs(false)} />}
      <ThumbBaker />
      <SaveToLibrary />
      <Dialogs />
    </div>
  );
}

function Design() {
  const view = useStore((s) => s.view);
  const { leftOpen, rightOpen, focus } = useStore();
  const setPanels = useStore((s) => s.setPanels);
  const left = leftOpen && !focus, right = rightOpen && !focus;
  return (
    <div className="flex-1 min-w-0 flex flex-col pr-3 pb-2 gap-1.5 max-md:pr-0 max-md:pb-0">
      <div className="flex-1 flex min-h-0 relative gap-3">
        {left && (
          <aside aria-label="Library" className="sheet-side w-[300px] shrink-0 min-h-0 no-print max-md:absolute max-md:inset-0 max-md:right-10 max-md:z-30 max-md:w-auto">
            <LeftPanel />
          </aside>
        )}
        <main className="stage flex-1 relative min-w-0 @container max-md:!rounded-none">
          {view === '2d' ? <Plan2D /> : <Scene3D />}
          <CanvasControls />
          <SelectionBar />
        </main>
        {right && (
          <aside aria-label="Details" className="sheet-side w-[328px] shrink-0 min-h-0 no-print max-[1180px]:absolute max-[1180px]:right-0 max-[1180px]:inset-y-0 max-[1180px]:z-20 max-[1180px]:shadow-lg max-md:left-6 max-md:w-auto max-md:z-30">
            <SideSheet />
          </aside>
        )}
        {left && <div className="md:hidden absolute inset-0 z-20 bg-black/25" onClick={() => setPanels({ leftOpen: false })} />}
      </div>
      {!focus && <Figures />}
    </div>
  );
}

/** The four figures that change as you draw. Each opens the screen that explains it. */
function Figures() {
  const { plan, checks } = useDerived();
  const setScreen = useStore((s) => s.setScreen);
  const reveal = useStore((s) => s.reveal);
  const open = checks.filter((c) => c.level !== 'info').length;
  const st = plan.storage;
  const figs: { v: string; l: string; go: Screen }[] = [
    { v: fmt(st.positions, 0), l: 'pallet positions', go: 'capacity' },
    { v: !st.positions ? 'No racks' : st.peakUse > 9.99 ? 'Over 999%' : pct(st.peakUse, 0), l: 'full on a peak day', go: 'capacity' },
    { v: fmt(plan.totalFte, 0), l: 'staff needed', go: 'workforce' },
    { v: eur2(plan.finance.perOrder), l: 'cost per order', go: 'finance' },
  ];
  return (
    <div className="flex items-stretch gap-1 shrink-0 no-print max-md:grid max-md:grid-cols-4 max-md:px-1">
      {figs.map((x) => <button key={x.l} className="fig max-md:!px-2 max-md:[&_b]:text-[15px]" onClick={() => setScreen(x.go)}><b>{x.v}</b><span className="max-md:!text-[11px]">{x.l}</span></button>)}
      <span className="flex-1 max-md:hidden" />
      <button className="fig !flex-row !items-center gap-2 max-md:hidden" onClick={() => reveal('space')}>
        <span className="grid place-items-center w-7 h-7 rounded-full" style={{ background: open ? 'var(--warn-soft)' : 'var(--ok-soft)', color: open ? 'var(--warn)' : 'var(--ok)' }}><Icon name={open ? 'warn' : 'check'} size={16} /></span>
        <span className="!text-[13.5px] font-semibold !text-[var(--ink)]">{open ? `${open} thing${open > 1 ? 's' : ''} to check` : 'Layout checks passed'}</span>
      </button>
    </div>
  );
}

function useShortcuts() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el?.closest('input,textarea,select,[contenteditable]')) return;
      const s = useStore.getState();
      const mod = e.metaKey || e.ctrlKey;
      const k = e.key.toLowerCase();
      const g = Math.max(0.01, s.project.settings.gridSize);
      if (mod && k === 'z') { e.preventDefault(); return e.shiftKey ? s.redo() : s.undo(); }
      if (mod && k === 'y') { e.preventDefault(); return s.redo(); }
      if (mod && k === 'd') { e.preventDefault(); return s.duplicateSelection(); }
      // Leave the browser's own copy alone when the person has highlighted text on the page.
      const textSelected = !!window.getSelection()?.toString();
      if (mod && k === 'c' && !textSelected && s.selection.length) { e.preventDefault(); s.copySelection(); return; }
      if (mod && k === 'x' && !textSelected && s.selection.length) { e.preventDefault(); return s.cutSelection(); }
      if (mod && k === 'v' && s.clipboard) { e.preventDefault(); return s.pasteClipboard(e.shiftKey); }
      if (mod && k === 's') { e.preventDefault(); return s.saveNow(); }
      if (mod && k === 'g') { e.preventDefault(); return e.shiftKey ? s.ungroupSelection() : s.groupSelection(); }
      if (mod) return;
      if (k === 'delete' || k === 'backspace') { e.preventDefault(); return s.deleteSelection(); }
      if (k === 'escape') { if (s.focus) s.setPanels({ focus: false }); s.select([]); return s.setTool('select'); }
      if (k === '\\' || k === '.') return s.setPanels({ focus: !s.focus });
      if (k === 'r') return s.rotateSelection(e.shiftKey ? -90 : 90);
      if (k === 'e') return s.rotateSelection(e.shiftKey ? -15 : 15);
      if (k === 'l') return s.toggleLockSelection();
      if (k === 'v') return s.setTool('select');
      if (k === 'h') return s.setTool('pan');
      if (k === 'z') return s.setTool('rect-zone');
      if (k === 'p') return s.setTool('poly-zone');
      if (k === 'w') return s.setTool('wall');
      if (k === 'm') return s.setTool('measure');
      if (k === 'n') return s.setTool('note');
      if (k === '1') return s.setView('2d');
      if (k === '2') return s.setView('iso');
      if (k === '3') return s.setView('persp');
      if (k === '4') return s.setView('top');
      if (k === '5') return s.setView('inside');
      if (k === 't') return s.setTool('shape-text');
      const step = e.shiftKey ? g * 10 : g;
      if (k === 'arrowleft') { e.preventDefault(); return s.nudgeSelection(-step, 0); }
      if (k === 'arrowright') { e.preventDefault(); return s.nudgeSelection(step, 0); }
      if (k === 'arrowup') { e.preventDefault(); return s.nudgeSelection(0, -step); }
      if (k === 'arrowdown') { e.preventDefault(); return s.nudgeSelection(0, step); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
}
