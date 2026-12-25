'use client';
import { useEffect, useState } from 'react';
import { create } from 'zustand';
import { Modal, Field } from './ui';

/** In-app questions and short messages, in place of the browser's own pop-ups. */
type Ask = { kind: 'text' | 'confirm'; title: string; body?: string; value?: string; ok: string; danger?: boolean; done: (v: string | null) => void };
const useDialogs = create<{ ask: Ask | null; toast: { text: string; n: number } | null }>(() => ({ ask: null, toast: null }));
let n = 0;
export const toast = (text: string) => useDialogs.setState({ toast: { text, n: ++n } });
export const askText = (title: string, value: string, ok: string) => new Promise<string | null>((done) => useDialogs.setState({ ask: { kind: 'text', title, value, ok, done } }));
export const askConfirm = (title: string, body: string, ok: string, danger = false) => new Promise<boolean>((r) => useDialogs.setState({ ask: { kind: 'confirm', title, body, ok, danger, done: (v) => r(v !== null) } }));

export default function Dialogs() {
  const { ask, toast: t } = useDialogs();
  useEffect(() => {
    if (!t) return;
    const id = setTimeout(() => useDialogs.setState({ toast: null }), 5000);
    return () => clearTimeout(id);
  }, [t]);
  return (
    <>
      {ask && <AskBox key={ask.title} a={ask} />}
      <div role="status" aria-live="polite" className="fixed z-[60] left-1/2 -translate-x-1/2 bottom-6 max-md:bottom-20 pointer-events-none">
        {t && <div className="px-4 py-3 rounded-[var(--r-xs)] text-white text-[13.5px] max-w-[440px]" style={{ background: 'var(--ink)' }}>{t.text}</div>}
      </div>
    </>
  );
}

function AskBox({ a }: { a: Ask }) {
  const [v, setV] = useState(a.value ?? '');
  const end = (r: string | null) => { useDialogs.setState({ ask: null }); a.done(r); };
  return (
    <Modal title={a.title} onClose={() => end(null)} plain>
      <form className="px-6 pb-6 flex flex-col gap-5" onSubmit={(e) => { e.preventDefault(); if (a.kind === 'confirm' || v.trim()) end(v.trim()); }}>
        {a.body && <p className="text-[14px] text-[var(--ink-2)]">{a.body}</p>}
        {a.kind === 'text' && <Field label="Name"><input className="inp" autoFocus value={v} onChange={(e) => setV(e.target.value)} onFocus={(e) => e.target.select()} /></Field>}
        <div className="flex justify-end gap-2">
          <button type="button" className="btn btn-ghost" onClick={() => end(null)}>Cancel</button>
          <button type="submit" className="btn btn-accent" style={a.danger ? { background: 'var(--err)' } : undefined} disabled={a.kind === 'text' && !v.trim()}>{a.ok}</button>
        </div>
      </form>
    </Modal>
  );
}
