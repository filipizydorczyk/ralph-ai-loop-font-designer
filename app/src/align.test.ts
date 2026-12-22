import { describe, expect, it } from "vitest";
import type { Glyph } from "../shared/model.js";
import { alignItems, alignOutline, distributeItems, itemCount } from "./align";

const rect = (x0: number, y0: number, w: number, h: number) => ({
  closed: true,
  points: [
    { x: x0, y: y0 },
    { x: x0, y: y0 + h },
    { x: x0 + w, y: y0 + h, out: { x: x0 + w + 5, y: y0 + h } },
    { x: x0 + w, y: y0 },
  ],
});
const bounds = (g: Glyph, c: number) => {
  const p = g.contours[c].points;
  return { x0: Math.min(...p.map((q) => q.x)), x1: Math.max(...p.map((q) => q.x)), y0: Math.min(...p.map((q) => q.y)), y1: Math.max(...p.map((q) => q.y)) };
};
const g3: Glyph = {
  unicode: 65,
  name: "A",
  advanceWidth: 600,
  contours: [rect(0, 0, 100, 100), rect(150, 50, 50, 200), rect(500, 20, 100, 60)],
};

describe("alignItems", () => {
  it("aligns contours to the left/right/center of the selection", () => {
    expect(bounds(alignItems(g3, [], "contours", "left"), 2).x0).toBe(0);
    expect(bounds(alignItems(g3, [], "contours", "right"), 0).x1).toBe(600);
    expect(bounds(alignItems(g3, [], "contours", "center"), 1)).toMatchObject({ x0: 275, x1: 325 });
  });
  it("aligns vertically and moves handles with their points", () => {
    const a = alignItems(g3, [], "contours", "baseline");
    expect([0, 1, 2].map((c) => bounds(a, c).y0)).toEqual([0, 0, 0]);
    const r = alignItems(g3, [], "contours", "top");
    expect(r.contours[2].points[2].out).toEqual({ x: 605, y: 250 });
    expect(bounds(alignItems(g3, [], "contours", "middle"), 0)).toMatchObject({ y0: 75, y1: 175 });
  });
  it("aligns selected points only", () => {
    const a = alignItems(g3, [{ c: 0, p: 0 }, { c: 1, p: 0 }], "points", "left");
    expect(a.contours[1].points[0].x).toBe(0);
    expect(a.contours[2]).toEqual(g3.contours[2]);
  });
  it("needs two items", () => {
    expect(itemCount(g3, [{ c: 0, p: 0 }], "contours")).toBe(1);
    expect(alignItems(g3, [{ c: 0, p: 0 }], "contours", "left")).toBe(g3);
  });
});

describe("distributeItems", () => {
  it("equalises horizontal gaps and keeps outer items", () => {
    const d = distributeItems(g3, [], "contours", "horizontal");
    const b = [0, 1, 2].map((c) => bounds(d, c));
    expect(b[0].x0).toBe(0);
    expect(b[2].x1).toBe(600);
    expect(b[1].x0 - b[0].x1).toBeCloseTo(b[2].x0 - b[1].x1);
  });
  it("distributes vertically and ignores fewer than 3 items", () => {
    const d = distributeItems(g3, [], "contours", "vertical");
    const b = [0, 1, 2].map((c) => bounds(d, c));
    const sorted = [...b].sort((p, q) => p.y0 - q.y0);
    expect(sorted[1].y0 - sorted[0].y1).toBeCloseTo(sorted[2].y0 - sorted[1].y1);
    expect(distributeItems(g3, [{ c: 0, p: 0 }, { c: 1, p: 0 }], "contours", "horizontal")).toBe(g3);
  });
});

describe("alignOutline", () => {
  const m = { ascender: 800, descender: -200 };
  const g: Glyph = { ...g3, contours: [rect(100, 100, 200, 300)] };
  it("aligns within the advance box", () => {
    expect(bounds(alignOutline(g, m, "left"), 0).x0).toBe(0);
    expect(bounds(alignOutline(g, m, "right"), 0).x1).toBe(600);
    expect(bounds(alignOutline(g, m, "center"), 0)).toMatchObject({ x0: 200, x1: 400 });
  });
  it("aligns vertically to metrics", () => {
    expect(bounds(alignOutline(g, m, "top"), 0).y1).toBe(800);
    expect(bounds(alignOutline(g, m, "baseline"), 0).y0).toBe(0);
    expect(bounds(alignOutline(g, m, "middle"), 0)).toMatchObject({ y0: 150, y1: 450 });
  });
});
