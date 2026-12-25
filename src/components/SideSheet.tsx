'use client';
import { useStore } from '@/store/project';
import PropertiesPanel from './panels/PropertiesPanel';
import SpacePanel from './panels/SpacePanel';
import NotesPanel from './panels/NotesPanel';
import Icon from './Icon';

const TABS = [['properties', 'Details'], ['space', 'Checks'], ['notes', 'Notes']] as const;

export default function SideSheet() {
  const tab = useStore((s) => s.rightTab);
  const setTab = useStore((s) => s.setRightTab);
  const setPanels = useStore((s) => s.setPanels);
  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="flex items-center gap-1 pl-3 pr-2 pt-3 pb-1">
        <div className="seg flex-1" role="group" aria-label="Details">{TABS.map(([id, l]) => <button key={id} className="flex-1 !px-2" aria-pressed={tab === id} onClick={() => setTab(id)}>{l}</button>)}</div>
        <button className="icon-btn" aria-label="Close details" onClick={() => setPanels({ rightOpen: false })}><Icon name="close" size={18} /></button>
      </div>
      <div className="flex-1 overflow-y-auto scroll-thin">{tab === 'properties' ? <PropertiesPanel /> : tab === 'space' ? <SpacePanel /> : <NotesPanel />}</div>
    </div>
  );
}
