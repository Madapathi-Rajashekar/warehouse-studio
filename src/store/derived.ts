'use client';
import { useStore } from './project';
import type { Project } from '@/lib/model/types';
import { computeSpace, type SpaceReport } from '@/lib/calc/space';
import { computePlan, layoutFacts, type LayoutFacts, type PlanResult } from '@/lib/calc/engine';
import { planChecks, type Check } from '@/lib/calc/checks';

export interface Derived { space: SpaceReport; facts: LayoutFacts; plan: PlanResult; checks: Check[] }

// One calculation per project version, shared by every screen that shows a figure.
const cache = new WeakMap<Project, Derived>();
export function derive(p: Project): Derived {
  let r = cache.get(p);
  if (!r) {
    const space = computeSpace(p);
    const facts = layoutFacts(p, space);
    const plan = computePlan(p.inputs, facts);
    cache.set(p, (r = { space, facts, plan, checks: planChecks(p, space, facts, plan) }));
  }
  return r;
}
export const useDerived = () => derive(useStore((s) => s.project));
export const useSpace = () => useDerived().space;
export const usePlan = () => useDerived().plan;
