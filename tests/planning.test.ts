import { describe, expect, it } from 'vitest';
import { newItem, newProject, newZone } from '@/lib/model/factory';
import { computeSpace } from '@/lib/calc/space';
import { planSVG } from '@/lib/io/exporters';
import { newAnnotation } from '@/lib/model/annotations';
import { rectFromCorner } from '@/lib/geometry/polygon';
import { useStore } from '@/store/project';

describe('floor space figures', () => {
  it('unallocated-to-zones and open floor are different figures', () => {
    const p = newProject({ length: 40, width: 25 });
    p.zones.push(newZone('storage', rectFromCorner(0, 0, 10, 10)));
    p.items.push(newItem('pallet-rack', { x: 30, y: 20 }));
    const s = computeSpace(p);
    expect(s.unallocated).toBeCloseTo(1000 - 100, 6);
    expect(s.openFloor).toBeCloseTo(1000 - (4 * 2.8 + 0.1) * 1.1, 6);
  });
});

describe('exports', () => {
  it('the SVG plan contains shapes, text, logos (with tint filter) and gate labels', () => {
    const p = newProject({ length: 40, width: 25 });
    p.assets.push({ id: 'img1', name: 'logo.png', dataUrl: 'data:image/png;base64,AAAA', width: 400, height: 160 });
    p.annotations.push(
      newAnnotation('rect', { x: 5, y: 5 }, 0, { cornerRadius: 1 }),
      newAnnotation('text', { x: 10, y: 10 }, 1, { text: 'Van park' }),
      newAnnotation('logo', { x: 20, y: 10 }, 2, { assetId: 'img1', width: 5, height: 2, logoMode: 'tint', tint: '#0071e3' }),
      newAnnotation('arrow', { x: 2, y: 2 }, 3, { points: [{ x: 0, y: 0 }, { x: 5, y: 0 }] }),
    );
    const gate = newItem('gate-flat', { x: 0, y: 10 });
    gate.label = 'Dock 1';
    p.items.push(gate);
    const svg = planSVG(p);
    expect(svg).toContain('rx="1"');
    expect(svg).toContain('Van park');
    expect(svg).toContain('href="data:image/png;base64,AAAA"');
    expect(svg).toContain('flood-color="#0071e3"');
    expect(svg).toContain('Dock 1');
    // Valid XML attributes: no element carries two transform attributes.
    expect(/transform="[^"]*"[^>]*transform="/.test(svg)).toBe(false);
  });
});

describe('gates are numbered when placed', () => {
  it('gives each new loading gate the next free number', () => {
    useStore.setState({ project: newProject({ length: 40, width: 25 }) });
    const s = useStore.getState();
    s.addItem('gate-flat', { x: 0, y: 5 });
    s.addItem('gate-bridge', { x: 0, y: 12 });
    s.addItem('door', { x: 0, y: 20 });
    const labels = useStore.getState().project.items.map((i) => i.label);
    expect(labels).toEqual(['Dock 1', 'Dock 2', undefined]);
  });
});

describe('site zones may lie outside the building', () => {
  it('parking outside the building is not an error; a workshop outside is', () => {
    const p = newProject({ length: 40, width: 25 });
    p.zones.push(newZone('parking', rectFromCorner(45, 0, 20, 10)), newZone('packing', rectFromCorner(45, 15, 10, 10)));
    const errs = computeSpace(p).warnings.filter((w) => w.level === 'error');
    expect(errs).toHaveLength(1);
    expect(errs[0].message).toContain('Packing');
  });
});
