import { describe, expect, it } from 'vitest';
import { newItem, newProject, newZone } from '@/lib/model/factory';
import { rectFromCorner } from '@/lib/geometry/polygon';
import { computeSpace } from '@/lib/calc/space';
import { applyRack, bayPitch, beamLength, maxLevels, rackAisles, rackPositions, rackSize } from '@/lib/calc/rack';
import { breakEven, computePlan, doorsNeeded, fteFor, layoutFacts, positionsNeeded, sensitivity, stockFromFlow } from '@/lib/calc/engine';
import { defaultInputs, INPUT_KEYS, inputStatus, normaliseInputs } from '@/lib/calc/inputs';
import { erlangWait, runNetwork, rng, simulateDay, defaultSim, type Job } from '@/lib/calc/simulate';
import { derive } from '@/store/derived';

/** Expected values come from the published source named in each test, or from arithmetic written out beside it. */
describe('racking against published figures', () => {
  it('three Euro pallets need the standard 2.70 m beam', () => {
    expect(beamLength(3)).toBeCloseTo(3 * 0.8 + 4 * 0.075, 9);
    expect(beamLength(3)).toBeCloseTo(2.7, 9);
    expect(bayPitch(3)).toBeCloseTo(2.8, 9);
  });
  it('CALP warehouse dataset (CC BY 4.0): 17 aisles, 27 bays, about 2,750 positions a level and 13,750 over five', () => {
    // Three pallets per bay is our reading of the dataset, not stated in it.
    const perLevel = 17 * rackPositions({ bays: 27, levels: 1, palletsPerBay: 3, sides: 2, loadHeight: 1.5 });
    expect(perLevel).toBe(2754);
    expect(Math.abs(perLevel / 2750 - 1)).toBeLessThan(0.005);
    expect(Math.abs((perLevel * 5) / 13750 - 1)).toBeLessThan(0.005);
  });
  it('levels stay under the sprinklers', () => {
    // pitch 1.75; 10 m hall: 4 × 1.75 + 1.5 = 8.5 fits under 9.543, one more level (10.25) does not.
    expect(maxLevels(10, 1.5, 0.457)).toBe(5);
    expect(maxLevels(1.5, 1.5, 0.457)).toBe(0);
    // Exactly enough room must count.
    expect(maxLevels(8.5 + 0.457, 1.5, 0.457)).toBe(5);
  });
  it('changing a rack keeps its size and positions in step', () => {
    const r = newItem('pallet-rack', { x: 0, y: 0 });
    applyRack(r, { bays: 10, levels: 3, sides: 2 });
    expect(r.storagePositions).toBe(10 * 3 * 3 * 2);
    expect(r.length).toBeCloseTo(28.1, 9);
    expect(r.width).toBeCloseTo(2.4, 9);
    expect(r.height).toBeCloseTo(rackSize(r.rack!).height, 9);
  });
  it('measures the aisle between facing racks, at any rotation, and ignores back-to-back gaps', () => {
    for (const rot of [0, 30, 90, 180]) {
      const p = newProject({ length: 200, width: 200 });
      const t = (rot * Math.PI) / 180;
      const at = (across: number) => ({ ...newItem('pallet-rack', { x: 100 - Math.sin(t) * across, y: 100 + Math.cos(t) * across }), rotation: rot });
      p.items.push(at(0), at(1.1 + 2.9), at(2 * 1.1 + 2.9 + 0.2)); // 2.9 m aisle, then a 0.1 m flue
      p.items[2].x = 100 - Math.sin(t) * (1.1 * 2 + 2.9 + 0.1); p.items[2].y = 100 + Math.cos(t) * (1.1 * 2 + 2.9 + 0.1);
      const a = rackAisles(p);
      expect(a).toHaveLength(1);
      expect(a[0].width).toBeCloseTo(2.9, 6);
    }
  });
});

describe('capacity, staffing and docks', () => {
  it("Little's law: 10,000 pallets turning four times a year is 40,000 a year, 20 an hour over 2,000 hours", () => {
    expect(stockFromFlow(40000 / 250, 250 / 4)).toBeCloseTo(10000, 9);
    expect(40000 / 2000).toBe(20);
  });
  it('positions needed', () => {
    // 120 × 20 = 2,400; × 1.25 × 1.1 ÷ 0.85 = 3,882.4
    expect(positionsNeeded(2400, 1.25, 0.1, 0.85)).toBe(3883);
  });
  it('dock doors: 300 pallets, 20 a truck, 1.5 h each is 22.5 door-hours, so 3 doors in 8 hours', () => {
    expect((300 / 20) * 1.5).toBe(22.5);
    expect(doorsNeeded(15, 1.5, 8, 1)).toBe(3);
    expect(doorsNeeded(16, 1.5, 8, 1)).toBe(3); // exactly 24 hours: no fourth door from rounding dust
  });
  it('staff on the payroll', () => {
    // 100 pallets × 3 min = 5 h; 8 × 0.9 × 0.85 × 0.86 = 5.2632 h per person
    expect(fteFor(100, 3, { hoursPerShift: 8, breakShare: 0.1, productivity: 0.85, absence: 0.14 })).toBeCloseTo(5 / 5.2632, 6);
  });
  it('break-even', () => {
    expect(breakEven(100000, 5, 3)).toBe(50000);
    expect(breakEven(100000, 3, 3)).toBeUndefined();
  });
});

describe('the plan as a whole', () => {
  const setup = () => {
    const p = newProject({ length: 100, width: 50, clearHeight: 10 });
    const rack = { ...newItem('pallet-rack-double', { x: 30, y: 10 }) };
    applyRack(rack, { bays: 15, levels: 5 });
    p.items.push(rack, { ...newItem('gate-bridge', { x: 10, y: 50 }), gateUse: 'inbound' as const }, { ...newItem('gate-bridge', { x: 20, y: 50 }), gateUse: 'outbound' as const }, newItem('packing-bench', { x: 80, y: 20 }), newItem('forklift', { x: 80, y: 40 }));
    p.zones.push(newZone('storage', rectFromCorner(5, 5, 50, 20)), newZone('packing', rectFromCorner(70, 10, 20, 20)), newZone('reserved', rectFromCorner(90, 40, 10, 10)), newZone('circulation', rectFromCorner(0, 30, 90, 5)));
    p.inputs.rent = 70;
    return p;
  };
  it('floor shares', () => {
    const f = derive(setup()).facts;
    expect(f.buildingArea).toBeCloseTo(5000, 6);
    expect(f.usableArea).toBeCloseTo(4900, 6);
    expect(f.storageArea).toBeCloseTo(1000, 6);
    expect(f.operationArea).toBeCloseTo(400, 6);
    expect(f.aisleArea).toBeCloseTo(450, 6);
    expect(f.positions).toBe(15 * 5 * 3 * 2);
  });
  it('yearly cost equals its parts and splits into fixed and variable', () => {
    const p = setup(), { facts, plan } = derive(p), F = plan.finance;
    expect(F.rent).toBeCloseTo(70 * 5000, 6);
    expect(F.energy).toBeCloseTo(36.6 * 0.2 * 5000, 6);
    expect(F.trucks).toBe(9000);
    expect(F.investment).toBeCloseTo(450 * 60 + 150000, 6);
    const parts = F.labourDirect + F.labourIndirect + F.rent + F.energy + F.trucks + F.writeOff + F.consumables + F.entered + F.other;
    expect(F.total).toBeCloseTo(parts, 4);
    expect(F.fixed + F.variable).toBeCloseTo(F.total, 4);
    expect(F.perOrder * F.ordersPerYear).toBeCloseTo(F.total, 4);
    // Hand check of direct labour: staff × 8 h × 250 days × €30.60.
    expect(F.labourDirect).toBeCloseTo(plan.directFte * 8 * 250 * 30.6, 4);
    void facts;
  });
  it('at the break-even volume, income equals cost', () => {
    const { plan: { finance: F } } = derive(setup());
    const orders = F.breakEvenPerDay! * 250;
    expect(orders * 6.5).toBeCloseTo(F.fixed + orders * F.variablePerOrder, 3);
  });
  it('the bottleneck sets the largest daily volume', () => {
    const p = setup(), { plan, facts } = derive(p);
    expect(plan.bottleneck!.ratio).toBeCloseTo(Math.min(...plan.limits.map((l) => l.ratio)), 9);
    // Ask for exactly that volume and the tightest limit is used in full.
    const k = plan.bottleneck!.ratio;
    const q = computePlan({ ...p.inputs, ordersPerDay: p.inputs.ordersPerDay * k, palletsInPerDay: p.inputs.palletsInPerDay * k, palletsOutPerDay: p.inputs.palletsOutPerDay * k }, facts);
    if (k > 0) expect(q.bottleneck!.ratio).toBeCloseTo(1, 6);
  });
  it('unassigned dock doors serve both directions', () => {
    const p = setup();
    p.items.push(newItem('gate-bridge', { x: 30, y: 50 }));
    const f = derive(p).facts;
    expect([f.doorsIn, f.doorsOut, f.doorsBoth]).toEqual([1, 1, 1]);
  });
  it('an empty building gives finite figures and says what is missing', () => {
    const d = derive(newProject());
    for (const v of Object.values(d.plan.finance)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
    expect(d.plan.maxOrdersPerDay).toBe(0);
    expect(d.checks.some((c) => c.text.includes('No pallet positions'))).toBe(true);
    expect(d.checks.some((c) => c.text.includes('Rent is not set'))).toBe(true);
  });
  it('flags a narrow aisle and a rack above the sprinkler gap', () => {
    const p = setup();
    const b = { ...newItem('pallet-rack', { x: 30, y: 10 + 1.2 + 2 + 0.55 }) };
    applyRack(b, { bays: 15, levels: 6 });
    p.items.push(b);
    const t = derive(p).checks.map((c) => c.text).join('\n');
    expect(t).toContain('2.00 m wide');
    expect(t).toContain('Use fewer levels');
  });
  it('sensitivity ranks inputs by effect', () => {
    const p = setup();
    const s = sensitivity(p.inputs, layoutFacts(p, computeSpace(p)), ['wage', 'energyPrice']);
    expect(s[0].key).toBe('wage');
    expect(s[0].up).toBeGreaterThan(0);
    expect(s[0].down).toBeLessThan(0);
  });
});

describe('inputs', () => {
  it('keeps source, assumption and own values apart', () => {
    expect(inputStatus('wage', 30.6)).toBe('sourced');
    expect(inputStatus('minPack', 2)).toBe('assumption');
    expect(inputStatus('minPack', 1.8)).toBe('yours');
  });
  it('repairs missing, invalid and out-of-range values', () => {
    const i = normaliseInputs({ shifts: 9, wage: 'x', productivity: 0, extra: 1 });
    expect(i.shifts).toBe(3);
    expect(i.wage).toBe(30.6);
    expect(i.productivity).toBe(0.1);
    expect(Object.keys(i).sort()).toEqual([...INPUT_KEYS].sort());
  });
});

describe('simulator', () => {
  const poisson = (rate: number, end: number, seed: number): Job[] => { const r = rng(seed), out: Job[] = []; for (let t = 0; ;) { t -= Math.log(1 - r()) / rate; if (t > end) return out; out.push({ at: t, route: [0], flow: 'x' }); } };
  const matchesQueueFormula = (c: number, rho: number) => {
    const mean = 4, rate = (rho * c) / mean;
    const waits = [1, 2, 3, 4, 5, 6].map((s) => runNetwork([{ key: 'a', name: 'a', servers: c, mean }], poisson(rate, 300000, s), 300000, s + 50));
    const w = waits.reduce((a, r) => a + r.stages[0].avgWait, 0) / 6, u = waits.reduce((a, r) => a + r.stages[0].use, 0) / 6;
    const exact = erlangWait(rate, 1 / mean, c);
    expect(Math.abs(w / exact - 1)).toBeLessThan(0.05);
    expect(Math.abs(u - rho)).toBeLessThan(0.01);
  };
  it.each([[1, 0.7], [3, 0.8]])('matches the exact M/M/c waiting time with %i servers at %f use', (c, rho) => matchesQueueFormula(c, rho));
  it('matches the exact M/M/c waiting time with 8 servers at 0.85 use', () => matchesQueueFormula(8, 0.85), 20_000);
  it('Erlang C itself: one server at 50% use waits as long as one service', () => {
    expect(erlangWait(0.5, 1, 1)).toBeCloseTo(1, 9);
  });
  it('gives the same answer for the same seed and never loses a job', () => {
    const jobs: Job[] = Array.from({ length: 500 }, (_, k) => ({ at: k, route: [0, 1], flow: 'x' }));
    const st = [{ key: 'a', name: 'a', servers: 2, mean: 3 }, { key: 'b', name: 'b', servers: 1, mean: 0.8 }];
    const a = runNetwork(st, jobs, 1e6, 9), b = runNetwork(st, jobs, 1e6, 9);
    expect(a).toEqual(b);
    expect(a.flows.x.done).toBe(500);
  });
  it('a day with nobody packing ships nothing; with planned staff most orders leave', () => {
    const p = newProject();
    const plan = derive(p).plan, i = defaultInputs(), set = { ...defaultSim(plan, i), runs: 5 };
    const ok = simulateDay(i, plan, set);
    expect(ok.onTime.mean).toBeGreaterThan(0.9);
    const none = simulateDay(i, plan, { ...set, people: { ...set.people, pack: 0 } });
    expect(none.ordersDone.mean).toBe(0);
    expect(none.stages.find((s) => s.key === 'pack')!.left.mean).toBeGreaterThan(100);
  });
});
