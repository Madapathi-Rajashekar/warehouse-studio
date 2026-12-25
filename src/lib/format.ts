const nf = (dp: number) => new Intl.NumberFormat('en-GB', { minimumFractionDigits: dp, maximumFractionDigits: dp });
const cache = new Map<number, Intl.NumberFormat>();
export function fmt(v: number | undefined | null, dp = 1): string {
  if (v === undefined || v === null || !Number.isFinite(v)) return '—';
  if (!cache.has(dp)) cache.set(dp, nf(dp));
  return cache.get(dp)!.format(v);
}
export const m2 = (v: number | undefined, dp = 1) => `${fmt(v, dp)} m²`;
export const m = (v: number | undefined, dp = 2) => `${fmt(v, dp)} m`;
export const pct = (v: number | undefined, dp = 1) => (v === undefined || !Number.isFinite(v) ? '—' : `${fmt(v * 100, dp)}%`);
const eur = new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
export const euro = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? '—' : eur.format(v));
