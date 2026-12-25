import type { PlanInputs } from './inputs';
import type { PlanResult, ProcessKey } from './engine';

/**
 * Discrete-event simulation of a queueing network. Each stage has a number of people working in parallel
 * and one first-come, first-served queue. Runs are seeded, so the same inputs always give the same answer.
 */

/** Small, fast, seedable generator (mulberry32). */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Stage { key: string; name: string; servers: number; /** Mean service time (min). */ mean: number }
export interface Job { at: number; route: number[]; flow: string; /** Multiplies the service time at every stage. */ size?: number }
export interface StageStats { key: string; name: string; servers: number; done: number; busy: number; use: number; avgWait: number; maxQueue: number; left: number; queue: number[] }
export interface RunResult { stages: StageStats[]; flows: Record<string, { arrived: number; done: number; avgTime: number; p95Time: number; lastDone: number }> }

/** Binary heap of [time, order, stage, job]; the order number keeps ties deterministic. */
class Heap {
  private a: [number, number, number, number][] = [];
  get size() { return this.a.length; }
  push(v: [number, number, number, number]) {
    const a = this.a; a.push(v);
    let i = a.length - 1;
    while (i) { const p = (i - 1) >> 1; if (!this.less(i, p)) break; [a[i], a[p]] = [a[p], a[i]]; i = p; }
  }
  pop() {
    const a = this.a, top = a[0], end = a.pop()!;
    if (a.length) {
      a[0] = end;
      let i = 0;
      for (;;) { let m = i; const l = 2 * i + 1, r = l + 1; if (l < a.length && this.less(l, m)) m = l; if (r < a.length && this.less(r, m)) m = r; if (m === i) break; [a[i], a[m]] = [a[m], a[i]]; i = m; }
    }
    return top;
  }
  private less(i: number, j: number) { const x = this.a[i], y = this.a[j]; return x[0] < y[0] || (x[0] === y[0] && x[1] < y[1]); }
}

/**
 * Run the network until `horizon` minutes. Work still waiting then is reported as `left`.
 * Service times are exponential (`cv` = 1) or Erlang with the nearest whole shape for a smaller `cv`.
 */
export function runNetwork(stages: Stage[], jobs: Job[], horizon: number, seed: number, opts: { cv?: number; sample?: number } = {}): RunResult {
  const rand = rng(seed);
  const shape = Math.max(1, Math.round(1 / (opts.cv ?? 1) ** 2));
  const service = (mean: number) => { let s = 0; for (let k = 0; k < shape; k++) s -= Math.log(1 - rand()); return (s / shape) * mean; };
  const step = opts.sample ?? 0;
  const samples = step ? Math.floor(horizon / step) + 1 : 0;
  const st = stages.map((s) => ({ s, free: s.servers, q: [] as number[], head: 0, busy: 0, wait: 0, started: 0, done: 0, max: 0, series: [] as number[] }));
  const pos = new Int32Array(jobs.length), queued = new Float64Array(jobs.length);
  const finish = new Float64Array(jobs.length).fill(-1);
  const heap = new Heap();
  let n = 0, nextSample = 0;
  jobs.forEach((j, k) => heap.push([j.at, n++, -1, k]));

  const start = (x: (typeof st)[number], stage: number, job: number, t: number) => {
    const d = service(x.s.mean * (jobs[job].size ?? 1));
    x.free--; x.started++; x.wait += t - queued[job];
    x.busy += Math.min(horizon, t + d) - t;
    heap.push([t + d, n++, stage, job]);
  };
  const enter = (job: number, t: number) => {
    const r = jobs[job].route;
    if (pos[job] >= r.length) { finish[job] = t; return; }
    const stage = r[pos[job]], x = st[stage];
    queued[job] = t;
    if (x.free > 0) start(x, stage, job, t);
    else { x.q.push(job); x.max = Math.max(x.max, x.q.length - x.head); }
  };

  while (heap.size) {
    const [t, , stage, job] = heap.pop();
    while (samples && nextSample < samples && nextSample * step <= Math.min(t, horizon)) { for (const x of st) x.series.push(x.q.length - x.head); nextSample++; }
    if (t > horizon) break;
    if (stage >= 0) {
      const x = st[stage];
      x.free++; x.done++; pos[job]++;
      if (x.head < x.q.length) start(x, stage, x.q[x.head++], t);
    }
    enter(job, t);
  }
  while (nextSample < samples) { for (const x of st) x.series.push(x.q.length - x.head); nextSample++; }

  const flows: RunResult['flows'] = {};
  for (const name of new Set(jobs.map((j) => j.flow))) {
    const times: number[] = [];
    let arrived = 0, last = 0;
    jobs.forEach((j, k) => { if (j.flow !== name) return; if (j.at <= horizon) arrived++; if (finish[k] >= 0) { times.push(finish[k] - j.at); last = Math.max(last, finish[k]); } });
    times.sort((a, b) => a - b);
    flows[name] = { arrived, done: times.length, avgTime: times.reduce((a, b) => a + b, 0) / (times.length || 1), p95Time: times[Math.min(times.length - 1, Math.floor(times.length * 0.95))] ?? 0, lastDone: last };
  }
  return {
    flows,
    stages: st.map((x) => ({
      key: x.s.key, name: x.s.name, servers: x.s.servers, done: x.done, busy: x.busy, use: x.s.servers ? x.busy / (x.s.servers * horizon) : 0,
      avgWait: x.started ? x.wait / x.started : 0, maxQueue: x.max, left: x.q.length - x.head, queue: x.series,
    })),
  };
}

/** Mean queueing time in an M/M/c queue (Erlang C), used to check the simulator. Rates per minute. */
export function erlangWait(lambda: number, mu: number, c: number) {
  const a = lambda / mu, rho = a / c;
  if (rho >= 1) return Infinity;
  let sum = 0, term = 1;
  for (let k = 0; k < c; k++) { sum += term; term *= a / (k + 1); }
  const top = term / (1 - rho);
  return top / (sum + top) / (c * mu - lambda);
}

export interface SimSettings {
  /** People at each step at any one time. */
  people: Record<ProcessKey, number>;
  /** Volume compared with the planned average day. */
  load: number;
  /** Share of the day's orders already waiting when the shift starts. */
  waiting: number;
  /** Last order accepted, as a share of the working day. */
  cutOff: number;
  runs: number;
  seed: number;
}

export const SIM_KEYS: ProcessKey[] = ['receive', 'qc', 'putaway', 'replenish', 'pick', 'pack', 'load', 'returns'];

export function defaultSim(plan: PlanResult, i: PlanInputs): SimSettings {
  return { people: Object.fromEntries(plan.processes.map((p) => [p.key, Math.max(p.peakPeople > 0 ? 1 : 0, Math.ceil(p.peakPeople - 1e-9))])) as SimSettings['people'], load: i.peakFactor, waiting: 0.4, cutOff: 0.75, runs: 20, seed: 1 };
}

export interface Range { mean: number; low: number; high: number }
export interface SimResult {
  horizon: number;
  sample: number;
  ordersIn: Range; ordersDone: Range; orderTime: Range; orderP95: Range; palletsInDone: Range; palletsOutDone: Range;
  /** Share of the day's orders packed before the end of the last shift. */
  onTime: Range;
  stages: { key: ProcessKey; name: string; people: number; /** Lower than people when too few stations are drawn. */ working: number; use: Range; wait: Range; maxQueue: Range; left: Range; /** Mean queue over all runs, one value per sample. */ queue: number[] }[];
}

const range = (v: number[]): Range => {
  const s = [...v].sort((a, b) => a - b);
  const q = (f: number) => s[Math.min(s.length - 1, Math.max(0, Math.round(f * (s.length - 1))))];
  return { mean: s.reduce((a, b) => a + b, 0) / s.length, low: q(0.1), high: q(0.9) };
};

/** One working day of the warehouse, repeated with different random arrivals and work times. */
export function simulateDay(i: PlanInputs, plan: PlanResult, set: SimSettings): SimResult {
  const horizon = i.shifts * i.hoursPerShift * 60;
  const pace = (1 - i.breakShare) * i.productivity;
  const procs = SIM_KEYS.map((k) => plan.processes.find((p) => p.key === k)!);
  // A station limits how many people can work, once at least one has been drawn.
  const working = procs.map((p) => { const n = Math.max(0, Math.round(set.people[p.key] ?? 0)); return p.station && p.stationsDrawn > 0 ? Math.min(n, p.stationsDrawn) : n; });
  const stages: Stage[] = procs.map((p, k) => ({ key: p.key, name: p.name, servers: working[k], mean: p.minutes / pace }));
  const at = Object.fromEntries(SIM_KEYS.map((k, n) => [k, n])) as Record<ProcessKey, number>;
  const per = Math.max(1, Math.round(i.palletsPerTruck));
  const vol = { orders: plan.day.orders * set.load, palletsIn: plan.day.palletsIn * set.load, palletsOut: plan.day.palletsOut * set.load };
  const sample = Math.max(5, horizon / 96);
  const runs = Array.from({ length: Math.max(1, Math.round(set.runs)) }, (_, r) => {
    const rand = rng(set.seed * 7919 + r);
    // Poisson arrivals over [from, to]: draw the count, then spread it evenly at random.
    const count = (mean: number) => { if (mean <= 0) return 0; if (mean > 60) { const z = Math.sqrt(-2 * Math.log(1 - rand())) * Math.cos(2 * Math.PI * rand()); return Math.max(0, Math.round(mean + z * Math.sqrt(mean))); } let n = 0, p = Math.exp(-mean), s = p; const u = rand(); while (u > s && n < 500) { n++; p *= mean / n; s += p; } return n; };
    const jobs: Job[] = [];
    const orders = count(vol.orders), window = Math.min(horizon, i.dockWindow * 60);
    for (let k = 0; k < orders; k++) {
      jobs.push({ at: rand() < set.waiting ? 0 : rand() * horizon * set.cutOff, route: [at.pick, at.pack], flow: 'orders' });
    }
    for (let left = Math.round(vol.palletsIn); left > 0; left -= per) {
      const t = rand() * window * 0.9;
      for (let k = 0; k < Math.min(per, left); k++) jobs.push({ at: t, route: rand() < i.qcShare ? [at.receive, at.qc, at.putaway] : [at.receive, at.putaway], flow: 'in' });
    }
    for (let k = count(vol.palletsOut); k > 0; k--) jobs.push({ at: rand() * horizon * 0.85, route: [at.load], flow: 'out' });
    for (let k = count(vol.palletsOut * (1 - i.fullPalletShare)); k > 0; k--) jobs.push({ at: rand() * horizon * 0.85, route: [at.replenish], flow: 'replenish' });
    for (let k = count(vol.orders * i.returnRate); k > 0; k--) jobs.push({ at: rand() * horizon * 0.85, route: [at.returns], flow: 'returns' });
    // An order is one picking job of several lines, so its pick time is the line time × lines per order.
    const net = stages.map((s) => (s.key === 'pick' ? { ...s, mean: s.mean * i.linesPerOrder } : s));
    return runNetwork(net, jobs, horizon, set.seed * 104729 + r, { cv: 0.5, sample });
  });
  const flow = (name: string, f: 'arrived' | 'done' | 'avgTime' | 'p95Time') => range(runs.map((r) => r.flows[name]?.[f] ?? 0));
  return {
    horizon, sample,
    ordersIn: flow('orders', 'arrived'), ordersDone: flow('orders', 'done'), orderTime: flow('orders', 'avgTime'), orderP95: flow('orders', 'p95Time'),
    palletsInDone: flow('in', 'done'), palletsOutDone: flow('out', 'done'),
    onTime: range(runs.map((r) => (r.flows.orders?.arrived ? r.flows.orders.done / r.flows.orders.arrived : 1))),
    stages: procs.map((p, k) => ({
      key: p.key, name: p.name, people: Math.max(0, Math.round(set.people[p.key] ?? 0)), working: working[k],
      use: range(runs.map((r) => r.stages[k].use)), wait: range(runs.map((r) => r.stages[k].avgWait)), maxQueue: range(runs.map((r) => r.stages[k].maxQueue)), left: range(runs.map((r) => r.stages[k].left)),
      queue: runs[0].stages[k].queue.map((_, t) => runs.reduce((s, r) => s + (r.stages[k].queue[t] ?? 0), 0) / runs.length),
    })),
  };
}
