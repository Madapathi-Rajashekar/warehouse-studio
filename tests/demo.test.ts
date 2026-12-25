import { describe, expect, it } from 'vitest';
import { demoProject } from '@/lib/model/demo';
import { normaliseProject } from '@/lib/model/factory';
import { derive } from '@/store/derived';

describe('bundled demo warehouse', () => {
  const p = normaliseProject(JSON.parse(JSON.stringify(demoProject())));
  const d = derive(p);
  it('has no clashes, narrow aisles or racks that are too tall', () => {
    expect(d.checks.filter((c) => c.level !== 'info').map((c) => c.text)).toEqual([]);
  });
  it('counts its racks: 12 faces × 21 bays × 3 pallets × 5 levels', () => {
    expect(d.facts.positions).toBe(12 * 21 * 3 * 5);
  });
  it('can carry its own peak day', () => {
    expect(d.plan.bottleneck!.ratio).toBeGreaterThanOrEqual(1);
  });
  it('prints its headline figures', () => {
    const { storage: s, finance: f, limits } = d.plan;
    console.log(JSON.stringify({ pos: s.positions, needed: s.needed, use: s.use, peakUse: s.peakUse, fte: d.plan.totalFte, perOrder: f.perOrder, be: f.breakEvenPerDay, result: f.result, orders: d.plan.day.orders, limits: limits.map((l) => [l.name, l.have, +l.need.toFixed(1), +l.ratio.toFixed(2)]), aisle: d.facts.narrowestAisle }));
  });
});
