/** A warehouse front with dock doors, measured by a drawing's dimension line. src/app/icon.svg is the same drawing. */
export default function Logo({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden className="shrink-0">
      <path d="M2.5 11.6 16 3.5l13.5 8.1V23h-27z" fill="#1553b6" stroke="#1553b6" strokeWidth="1.6" strokeLinejoin="round" />
      <path d="M6.6 14.5h5v8.5h-5zM13.5 14.5h5v8.5h-5zM20.4 14.5h5v8.5h-5z" fill="#fff" />
      <path d="M2.7 26v4M29.3 26v4M2.7 28h26.6" stroke="#e8590c" strokeWidth="1.8" strokeLinecap="round" fill="none" />
    </svg>
  );
}
