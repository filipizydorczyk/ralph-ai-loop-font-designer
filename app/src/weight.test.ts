import { describe, expect, it } from "vitest";
import type { Glyph } from "../shared/model.js";
import { loadStarterVariant } from "../server/starter-font";
import { applyWeight, DEFAULT_WEIGHT, mirrorGlyph, offsetGlyph, slantGlyph } from "./weight";

const square = (x0: number, y0: number, s: number): Glyph["contours"][number] => ({
  closed: true,
  points: [
    { x: x0, y: y0 },
    { x: x0, y: y0 + s },
    { x: x0 + s, y: y0 + s },
    { x: x0 + s, y: y0 },
  ],
});
const glyph: Glyph = { unicode: 65, name: "A", advanceWidth: 600, contours: [square(100, 0, 200)] };

const area = (c: Glyph["contours"][number]) =>
  c.points.reduce((a, p, i) => {
    const q = c.points[(i + 1) % c.points.length];
    return a + (p.x * q.y - q.x * p.y) / 2;
  }, 0);

describe("slantGlyph", () => {
  it("shears around the baseline", () => {
    const s = slantGlyph(glyph, 45);
    expect(s.contours[0].points[0]).toMatchObject({ x: 100, y: 0 });
    expect(s.contours[0].points[1].x).toBeCloseTo(300);
  });
  it("moves handles too", () => {
    const g: Glyph = { ...glyph, contours: [{ closed: true, points: [{ x: 0, y: 0, out: { x: 0, y: 100 } }, { x: 50, y: 0 }, { x: 50, y: 50 }] }] };
    expect(slantGlyph(g, 45).contours[0].points[0].out?.x).toBeCloseTo(100);
  });
});

describe("mirrorGlyph", () => {
  it("mirrors horizontally in the advance box and keeps winding", () => {
    const m = mirrorGlyph(glyph, "h");
    const xs = m.contours[0].points.map((p) => p.x);
    expect(Math.min(...xs)).toBe(300);
    expect(Math.max(...xs)).toBe(500);
    expect(Math.sign(area(m.contours[0]))).toBe(Math.sign(area(glyph.contours[0])));
  });
  it("mirrors vertically about the outline center", () => {
    const g: Glyph = { ...glyph, contours: [{ closed: true, points: [{ x: 0, y: 0 }, { x: 0, y: 100 }, { x: 50, y: 0 }] }] };
    const ys = mirrorGlyph(g, "v").contours[0].points.map((p) => p.y).sort((a, b) => a - b);
    expect(ys).toEqual([0, 100, 100]);
    expect(mirrorGlyph(mirrorGlyph(g, "v"), "v").contours[0].points.map((p) => p.y).sort()).toEqual(
      g.contours[0].points.map((p) => p.y).sort(),
    );
  });
});

describe("offsetGlyph", () => {
  it("expands and contracts a square", () => {
    const grown = offsetGlyph(glyph, 20);
    const xs = grown.contours.flatMap((c) => c.points.map((p) => p.x));
    expect(Math.min(...xs)).toBeCloseTo(80, 0);
    expect(Math.max(...xs)).toBeCloseTo(320, 0);
    const thin = offsetGlyph(glyph, -20);
    expect(Math.max(...thin.contours[0].points.map((p) => p.x))).toBeCloseTo(280, 0);
    expect(offsetGlyph(glyph, -150).contours).toHaveLength(0);
  });
  it("keeps counters open when thickening an O-like glyph", () => {
    const g: Glyph = { ...glyph, contours: [square(0, 0, 300), { ...square(100, 100, 100), points: square(100, 100, 100).points.slice().reverse() }] };
    const grown = offsetGlyph(g, 10);
    expect(grown.contours).toHaveLength(2);
    expect(grown.contours.every((c) => c.closed)).toBe(true);
  });
  it("is smoke-tested on real glyphs and stays closed and valid", async () => {
    const v = await loadStarterVariant();
    for (const ch of "AOgBe8") {
      const g = v.glyphs.find((x) => x.unicode === ch.charCodeAt(0))!;
      for (const d of [25, -15]) {
        const out = applyWeight(g, { ...DEFAULT_WEIGHT, tool: "weight", distance: d });
        expect(out.contours.length).toBeGreaterThan(0);
        for (const c of out.contours) {
          expect(c.closed).toBe(true);
          expect(c.points.length).toBeGreaterThanOrEqual(3);
          expect(c.points.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true);
        }
      }
    }
  });
});
