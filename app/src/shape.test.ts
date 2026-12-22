import { describe, expect, it } from "vitest";
import type { Glyph } from "../shared/model";
import { roundCorners, sharpenCorners, simplify, smoothCurve } from "./shape";

const square = (size = 100): Glyph => ({
  unicode: 0x48,
  name: "H",
  advanceWidth: 200,
  contours: [
    {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: size, y: 0 },
        { x: size, y: size },
        { x: 0, y: size },
      ],
    },
  ],
});

describe("roundCorners", () => {
  it("replaces each corner with two points and handles", () => {
    const g = roundCorners(square(), [], 20);
    expect(g.contours[0].points).toHaveLength(8);
    expect(g.contours[0].closed).toBe(true);
    expect(g.contours[0].points[0]).toMatchObject({ x: 0, y: 20 });
    expect(g.contours[0].points[0].out).toBeDefined();
  });
  it("clamps radius to half the segment", () => {
    const g = roundCorners(square(), [], 500);
    expect(g.contours[0].points[0]).toMatchObject({ x: 0, y: 50 });
  });
  it("only touches selected points", () => {
    const g = roundCorners(square(), [{ c: 0, p: 0 }], 20);
    expect(g.contours[0].points).toHaveLength(5);
  });
  it("is a no-op for radius 0", () => {
    const s = square();
    expect(roundCorners(s, [], 0)).toBe(s);
  });
});

describe("sharpenCorners", () => {
  it("restores corners after rounding", () => {
    const g = sharpenCorners(roundCorners(square(), [], 20), [], 20);
    expect(g.contours[0].points).toHaveLength(4);
    const xs = g.contours[0].points.map((p) => [Math.round(p.x), Math.round(p.y)]);
    expect(xs).toEqual(expect.arrayContaining([[0, 0], [100, 0], [100, 100], [0, 100]]));
    expect(g.contours[0].points.every((p) => !p.in && !p.out)).toBe(true);
  });
  it("keeps large curves", () => {
    const g = roundCorners(square(), [], 40);
    expect(sharpenCorners(g, [], 5).contours[0].points).toHaveLength(8);
  });
});

describe("smoothCurve", () => {
  it("leaves straight corners alone and is a no-op at strength 0", () => {
    const s = square();
    expect(smoothCurve(s, [], 0.8).contours[0].points).toEqual(s.contours[0].points);
    const r = roundCorners(s, [], 20);
    expect(smoothCurve(r, [], 0)).toBe(r);
  });
  it("makes joins collinear at full strength", () => {
    const r = roundCorners(square(), [], 20);
    const p = smoothCurve(r, [], 1).contours[0].points[0];
    expect(p.in && p.out).toBeTruthy();
    const a = { x: p.in!.x - p.x, y: p.in!.y - p.y };
    const b = { x: p.out!.x - p.x, y: p.out!.y - p.y };
    expect(Math.abs(a.x * b.y - a.y * b.x)).toBeLessThan(1e-6);
  });
});

describe("simplify", () => {
  const withMid = (): Glyph => {
    const g = square();
    g.contours[0].points.splice(1, 0, { x: 50, y: 1 });
    return g;
  };
  it("removes near-collinear points within tolerance", () => {
    expect(simplify(withMid(), [], 2).contours[0].points).toHaveLength(4);
  });
  it("keeps points beyond tolerance", () => {
    expect(simplify(withMid(), [], 0.5).contours[0].points).toHaveLength(5);
  });
  it("never reduces a closed contour below 3 points and keeps closure", () => {
    const g = simplify(square(), [], 1000);
    expect(g.contours[0].points.length).toBeGreaterThanOrEqual(3);
    expect(g.contours[0].closed).toBe(true);
  });
});
