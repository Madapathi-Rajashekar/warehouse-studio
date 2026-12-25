import type { Pt } from './types';

/**
 * Floor markings for road and route pieces, in item-local plan metres: x along the length (direction of
 * travel), y across the width, origin at the centre. The 2D plan and the 3D model both draw from this,
 * so they always match. Marking widths are drawing conventions, not measured requirements.
 */
export type RouteKind = 'road' | 'forklift' | 'walkway' | 'zebra' | 'corner' | 'junction';

export type Mark =
  | { kind: 'rect'; x: number; y: number; w: number; h: number; color: string }
  | { kind: 'poly'; pts: Pt[]; color: string }
  | { kind: 'line'; pts: Pt[]; width: number; color: string; dash?: [number, number] };

export const ASPHALT = '#6e7378';
const WHITE = '#f5f5f2';
const YELLOW = '#f2c200';

export function routeMarks(kind: RouteKind, L: number, W: number): Mark[] {
  const hl = L / 2, hw = W / 2;
  const edge = (y: number, color = WHITE, width = 0.12): Mark => ({ kind: 'line', pts: [{ x: -hl, y }, { x: hl, y }], width, color });
  switch (kind) {
    case 'road':
      return [
        { kind: 'rect', x: 0, y: 0, w: L, h: W, color: ASPHALT },
        edge(-hw + 0.25),
        edge(hw - 0.25),
        { kind: 'line', pts: [{ x: -hl, y: 0 }, { x: hl, y: 0 }], width: 0.12, color: WHITE, dash: [1.5, 1.5] },
      ];
    case 'forklift': {
      // One-way route: yellow edges and chevrons pointing along +x.
      const marks: Mark[] = [{ kind: 'rect', x: 0, y: 0, w: L, h: W, color: '#c3c8cd' }, edge(-hw + 0.08, YELLOW, 0.1), edge(hw - 0.08, YELLOW, 0.1)];
      const a = Math.min(1.2, W * 0.35);
      for (let x = -hl + 2; x <= hl - 1; x += 4) marks.push({ kind: 'poly', pts: [{ x: x + a, y: 0 }, { x: x - a * 0.4, y: -a * 0.8 }, { x: x - a * 0.4, y: a * 0.8 }], color: YELLOW });
      return marks;
    }
    case 'walkway': {
      const marks: Mark[] = [{ kind: 'rect', x: 0, y: 0, w: L, h: W, color: '#4f9f68' }, edge(-hw + 0.06, WHITE, 0.08), edge(hw - 0.06, WHITE, 0.08)];
      // Footstep marks so the purpose reads at a glance.
      for (let x = -hl + 1; x <= hl - 0.5; x += 2) {
        marks.push({ kind: 'rect', x, y: -W * 0.12, w: 0.28, h: 0.14, color: WHITE }, { kind: 'rect', x: x + 0.6, y: W * 0.12, w: 0.28, h: 0.14, color: WHITE });
      }
      return marks;
    }
    case 'zebra': {
      // Stripes run along the direction of travel (x); people cross along y.
      const marks: Mark[] = [{ kind: 'rect', x: 0, y: 0, w: L, h: W, color: ASPHALT }];
      const n = Math.max(1, Math.floor(W / 1.0));
      for (let k = 0; k < n; k++) marks.push({ kind: 'rect', x: 0, y: -hw + 0.5 + k * (W / n), w: L * 0.9, h: 0.5, color: WHITE });
      return marks;
    }
    case 'corner': {
      // Quarter turn: road enters on the left edge and leaves through the bottom edge, curving around (−hl, hw).
      const marks: Mark[] = [];
      const arc = (r: number, steps = 18) => Array.from({ length: steps + 1 }, (_, i) => {
        const t = (i / steps) * (Math.PI / 2);
        return { x: -hl + r * Math.sin(t), y: hw - r * Math.cos(t) };
      });
      // The road is as wide as the piece: its inner corner is (−hl, hw), its outer edge a quarter circle.
      const R = Math.min(L, W);
      marks.push({ kind: 'poly', pts: [...arc(R), { x: -hl, y: hw }], color: ASPHALT });
      marks.push({ kind: 'line', pts: arc(R - 0.25), width: 0.12, color: WHITE });
      marks.push({ kind: 'line', pts: arc(R / 2), width: 0.12, color: WHITE, dash: [1.2, 1.2] });
      return marks;
    }
    case 'junction': {
      const marks: Mark[] = [{ kind: 'rect', x: 0, y: 0, w: L, h: W, color: ASPHALT }];
      // Give-way bars on each side's incoming half.
      marks.push({ kind: 'rect', x: -hl + 0.3, y: -W / 4, w: 0.3, h: W / 2 - 0.3, color: WHITE });
      marks.push({ kind: 'rect', x: hl - 0.3, y: W / 4, w: 0.3, h: W / 2 - 0.3, color: WHITE });
      marks.push({ kind: 'rect', x: L / 4, y: -hw + 0.3, w: L / 2 - 0.3, h: 0.3, color: WHITE });
      marks.push({ kind: 'rect', x: -L / 4, y: hw - 0.3, w: L / 2 - 0.3, h: 0.3, color: WHITE });
      return marks;
    }
  }
}

/** Split a polyline into drawable segments, honouring a dash pattern. */
export function lineSegments(pts: Pt[], dash?: [number, number]): [Pt, Pt][] {
  const out: [Pt, Pt][] = [];
  let carry = 0;
  for (let i = 1; i < pts.length; i++) {
    const a = pts[i - 1], b = pts[i];
    const L = Math.hypot(b.x - a.x, b.y - a.y);
    if (!dash) {
      out.push([a, b]);
      continue;
    }
    const [on, off] = dash;
    let s = carry;
    while (s < L) {
      const e = Math.min(L, s + on);
      if (e > Math.max(0, s)) {
        const s0 = Math.max(0, s);
        out.push([{ x: a.x + ((b.x - a.x) * s0) / L, y: a.y + ((b.y - a.y) * s0) / L }, { x: a.x + ((b.x - a.x) * e) / L, y: a.y + ((b.y - a.y) * e) / L }]);
      }
      s += on + off;
    }
    carry = s - L;
  }
  return out;
}
