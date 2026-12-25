'use client';
import dynamic from 'next/dynamic';

const App = dynamic(() => import('@/components/App'), {
  ssr: false,
  loading: () => <div className="h-dvh grid place-items-center text-[14px] text-[var(--ink-2)]">Opening your warehouse…</div>,
});

export default function Page() {
  return <App />;
}
