'use client';
import { useState } from 'react';
import { useStore } from '@/store/project';
import { INPUT_KEYS, TRUCK_AISLES, WAGES, defaultInputs, inputDef, inputStatus, type InputGroup } from '@/lib/calc/inputs';
import { fmt } from '@/lib/format';
import { Modal } from '../ui';
import { askConfirm } from '../Dialogs';
import { GROUPS, InputField, StatusChip } from './kit';

export function Presets({ group }: { group: InputGroup }) {
  const inputs = useStore((s) => s.project.inputs);
  const setInput = useStore((s) => s.setInput);
  const list = group === 'storage' ? { k: 'aisleWidth' as const, label: 'Lift truck', opts: TRUCK_AISLES } : group === 'finance' ? { k: 'wage' as const, label: 'Labour cost in', opts: WAGES.map((w) => ({ ...w, width: w.value })) } : null;
  if (!list) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5 mb-4">
      <span className="text-[13px] text-[var(--ink-2)] mr-1">{list.label}</span>
      {list.opts.map((o) => <button key={o.id} className="filter" aria-pressed={Math.abs(inputs[list.k] - o.width) < 1e-9} onClick={() => setInput(list.k, o.width)}>{o.label}</button>)}
    </div>
  );
}

export default function InputsDialog({ onClose }: { onClose: () => void }) {
  const [g, setG] = useState<InputGroup>('demand');
  const inputs = useStore((s) => s.project.inputs);
  const commit = useStore((s) => s.commit);
  const count = (st: string) => INPUT_KEYS.filter((k) => inputStatus(k, inputs[k]) === st).length;
  return (
    <Modal title="Assumptions" onClose={onClose} wide>
      <div className="px-6 pb-6">
        <p className="text-[var(--ink-2)] max-w-[70ch]">Every result comes from these {INPUT_KEYS.length} numbers and your drawing. {count('yours')} are yours, {count('sourced')} come from public sources and {count('assumption')} are starting values to replace.</p>
        <div className="flex flex-wrap gap-1.5 my-5" role="group" aria-label="Group">{GROUPS.map((x) => <button key={x.id} className="filter" aria-pressed={g === x.id} onClick={() => setG(x.id)}>{x.label}</button>)}</div>
        <Presets group={g} />
        <div className="overflow-x-auto">
          <table className="grid-t min-w-[640px]">
            <thead><tr><th>Input</th><th style={{ width: 130 }} className="r">Value</th><th>Unit</th><th>Status</th><th>Where it comes from</th><th /></tr></thead>
            <tbody>
              {INPUT_KEYS.filter((k) => inputDef(k).group === g).map((k) => {
                const d = inputDef(k), own = inputStatus(k, inputs[k]) === 'yours', f = d.pct ? 100 : 1;
                return (
                  <tr key={k}>
                    <td className="font-medium">{d.label}</td><td><InputField k={k} /></td><td className="text-[var(--ink-2)] whitespace-nowrap">{d.unit}</td><td><StatusChip k={k} /></td>
                    <td className="text-[var(--ink-2)] text-[13px]">{own ? `Entered by you. It started at ${fmt(d.value * f, d.value * f % 1 ? 2 : 0)}.` : d.source}</td>
                    <td>{own && <button className="btn btn-ghost btn-sm" onClick={() => useStore.getState().setInput(k, d.value)}>Reset</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <button className="btn btn-sm mt-5" onClick={async () => { if (await askConfirm('Reset every assumption?', 'Your own values go back to the starting values. Undo brings them back.', 'Reset all')) commit('reset inputs', (p) => void (p.inputs = defaultInputs())); }}>Reset all</button>
      </div>
    </Modal>
  );
}
