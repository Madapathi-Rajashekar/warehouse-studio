'use client';
import { useStore } from '@/store/project';
import type { Note, NotePriority, NoteStatus } from '@/lib/model/types';
import { newNote } from '@/lib/model/factory';
import { Field, Num, Section, Txt } from '../ui';
import { euro } from '@/lib/format';

const STATUSES: NoteStatus[] = ['Planned', 'Under Review', 'Approved', 'Completed'];
const PRIORITIES: NotePriority[] = ['Low', 'Medium', 'High', 'Critical'];

export default function NotesPanel() {
  const notes = useStore((s) => s.project.notes);
  const sel = useStore((s) => s.selection);
  const p = useStore((s) => s.project);
  const commit = useStore((s) => s.commit);
  const selectedNote = sel.find((x) => x.kind === 'note');
  const target = sel.find((x) => x.kind === 'item' || x.kind === 'zone');
  const nameOf = (id?: string) => (id ? [...p.items, ...p.zones].find((e) => e.id === id)?.name ?? '(deleted object)' : 'Pinned location');
  const list = target ? notes.filter((n) => n.targetId === target.id) : notes;

  return (
    <>
      <Section title={target ? `Notes on ${nameOf(target.id)}` : `All notes (${notes.length})`} right={
        <button className="btn btn-sm" onClick={() => useStore.getState().addNote(newNote({ targetId: target?.id, title: 'New note' }))}>+ Note</button>
      }>
        {!list.length && <div className="text-[12px] text-[var(--ink-2)]">No notes yet. Select an object and press “+ Note”, or use the Pin note tool (N) on the plan.</div>}
        <div className="flex flex-col gap-2">
          {list.map((n) => (
            <NoteCard key={n.id} n={n} open={selectedNote?.id === n.id || list.length === 1} label={nameOf(n.targetId)} update={(fn) => commit('note', (d) => fn(d.notes.find((x) => x.id === n.id)!))} />
          ))}
        </div>
      </Section>
    </>
  );
}

function NoteCard({ n, open, label, update }: { n: Note; open: boolean; label: string; update: (fn: (x: Note) => void) => void }) {
  const select = useStore((s) => s.select);
  const col = n.status === 'Completed' ? 'chip-ok' : n.priority === 'High' || n.priority === 'Critical' ? 'chip-err' : 'chip-warn';
  if (!open)
    return (
      <button className="text-left border rounded-md p-2 hover:bg-gray-50" style={{ borderColor: 'var(--line)' }} onClick={() => select([{ kind: 'note', id: n.id }])}>
        <div className="flex justify-between gap-2"><b className="truncate">{n.title}</b><span className={`chip ${col}`}>{n.status}</span></div>
        <div className="text-[11px] text-[var(--ink-2)] truncate">{label} · {n.priority}{n.estimatedCost ? ` · ${euro(n.estimatedCost)}` : ''}</div>
      </button>
    );
  return (
    <div className="border rounded-md p-2 flex flex-col gap-2" style={{ borderColor: '#74c0fc' }}>
      <div className="text-[11px] text-[var(--ink-2)]">{label} · {new Date(n.createdAt).toLocaleString('en-GB')}</div>
      <Field label="Title"><Txt value={n.title} onChange={(v) => update((x) => void (x.title = v))} /></Field>
      <Field label="Description"><Txt area value={n.description} onChange={(v) => update((x) => void (x.description = v))} placeholder="e.g. Requires 230 V power, lighting installation and approval from operations." /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label="Author"><Txt value={n.author} onChange={(v) => update((x) => void (x.author = v))} /></Field>
        <Field label="Priority">
          <select className="inp" value={n.priority} onChange={(e) => update((x) => void (x.priority = e.target.value as NotePriority))}>{PRIORITIES.map((s) => <option key={s}>{s}</option>)}</select>
        </Field>
        <Field label="Status">
          <select className="inp" value={n.status} onChange={(e) => update((x) => void (x.status = e.target.value as NoteStatus))}>{STATUSES.map((s) => <option key={s}>{s}</option>)}</select>
        </Field>
        <Field label="Estimated cost"><Num value={n.estimatedCost} onChange={(v) => update((x) => void (x.estimatedCost = v))} unit="€" min={0} dp={2} placeholder="—" /></Field>
      </div>
      <Field label="Equipment / installation requirements"><Txt area value={n.requirements} onChange={(v) => update((x) => void (x.requirements = v))} /></Field>
      <div>
        <div className="lbl mb-1">Attachments</div>
        <div className="flex flex-wrap gap-2">
          {n.attachments.map((a, i) => (
            <a key={i} href={a.dataUrl} download={a.name} className="chip" title="Download">
              {a.dataUrl.startsWith('data:image') ? <img src={a.dataUrl} alt={a.name} className="w-8 h-8 object-cover rounded" /> : '📎'} {a.name}
              <span className="text-[var(--ink-2)] cursor-pointer" onClick={(e) => { e.preventDefault(); update((x) => void x.attachments.splice(i, 1)); }}>×</span>
            </a>
          ))}
          <label className="btn btn-sm cursor-pointer">
            + Attach
            <input type="file" hidden accept="image/*,.pdf" onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              if (f.size > 1.5e6) return alert('Attachments are stored in the browser with the project; please keep files under 1.5 MB.');
              const url = await new Promise<string>((r) => { const fr = new FileReader(); fr.onload = () => r(fr.result as string); fr.readAsDataURL(f); });
              update((x) => void x.attachments.push({ name: f.name, dataUrl: url }));
            }} />
          </label>
        </div>
      </div>
      <button className="btn btn-sm self-end" style={{ color: 'var(--err)' }} onClick={() => useStore.getState().commit('delete note', (d) => void (d.notes = d.notes.filter((x) => x.id !== n.id)))}>Delete note</button>
    </div>
  );
}
