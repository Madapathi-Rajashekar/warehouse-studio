import { describe, expect, it } from 'vitest';
import { polygonArea, rectPolygon, rectFromCorner, intersectionArea, union, toGeom, geomArea, isSelfIntersecting, rectangleSides, centroid } from '@/lib/geometry/polygon';

describe('polygon area', () => {
  it('rectangle 100 × 60 = 6000 m²', () => expect(polygonArea(rectFromCorner(0, 0, 100, 60))).toBe(6000));
  it('workshop 20 × 15 = 300 m²', () => expect(polygonArea(rectFromCorner(10, 10, 20, 15))).toBe(300));
  it('is orientation independent', () => expect(polygonArea([...rectFromCorner(0, 0, 4, 3)].reverse())).toBe(12));
  it('L-shaped irregular footprint', () => {
    const L = [{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 100, y: 30 }, { x: 40, y: 30 }, { x: 40, y: 60 }, { x: 0, y: 60 }];
    expect(polygonArea(L)).toBe(100 * 30 + 40 * 30);
  });
  it('triangle', () => expect(polygonArea([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 6 }])).toBe(30));
  it('rotated rectangle keeps its area', () => {
    for (const r of [0, 17, 45, 90, 133]) expect(polygonArea(rectPolygon(5, 5, 3, 4, r))).toBeCloseTo(12, 9);
  });
  it('rectangleSides detects rotated rectangles and rejects others', () => {
    const s = rectangleSides(rectPolygon(0, 0, 3, 4, 30))!;
    expect(s.length).toBeCloseTo(3); expect(s.width).toBeCloseTo(4);
    expect(rectangleSides([{ x: 0, y: 0 }, { x: 4, y: 0 }, { x: 5, y: 3 }, { x: 0, y: 3 }])).toBeNull();
  });
  it('centroid of rectangle', () => expect(centroid(rectFromCorner(0, 0, 10, 4))).toEqual({ x: 5, y: 2 }));
  it('detects self-intersection (bow tie)', () => {
    expect(isSelfIntersecting([{ x: 0, y: 0 }, { x: 4, y: 4 }, { x: 4, y: 0 }, { x: 0, y: 4 }])).toBe(true);
    expect(isSelfIntersecting(rectFromCorner(0, 0, 4, 4))).toBe(false);
  });
});

describe('overlaps and unions', () => {
  it('overlap of two partially overlapping rectangles', () => {
    expect(intersectionArea(rectFromCorner(0, 0, 10, 10), rectFromCorner(5, 5, 10, 10))).toBeCloseTo(25, 9);
  });
  it('union does not double count', () => {
    const u = union([toGeom(rectFromCorner(0, 0, 10, 10)), toGeom(rectFromCorner(5, 5, 10, 10))]);
    expect(geomArea(u)).toBeCloseTo(175, 9);
  });
  it('touching rectangles have zero overlap', () => {
    expect(intersectionArea(rectFromCorner(0, 0, 10, 10), rectFromCorner(10, 0, 10, 10))).toBeCloseTo(0, 9);
  });
  it('contained rectangle overlap equals the smaller area', () => {
    expect(intersectionArea(rectFromCorner(0, 0, 10, 10), rectFromCorner(2, 2, 3, 3))).toBeCloseTo(9, 9);
  });
});
