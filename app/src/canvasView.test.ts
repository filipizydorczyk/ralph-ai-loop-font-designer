import { describe, expect, it } from "vitest";
import { fitView, glyphBounds, snap, toGlyph, toScreen, zoomAt } from "./canvasView";

const metrics = { unitsPerEm: 1000, ascender: 800, descender: -200 };

describe("canvasView", () => {
  it("round-trips screen and glyph coordinates", () => {
    const v = { scale: 0.5, originX: 40, originY: 300 };
    const s = toScreen(v, 120, 250);
    const g = toGlyph(v, s.x, s.y);
    expect(g.x).toBeCloseTo(120);
    expect(g.y).toBeCloseTo(250);
  });

  it("fit view keeps the ascender and descender inside the viewport", () => {
    const v = fitView(600, 500, metrics, 600);
    expect(toScreen(v, 0, 800).y).toBeGreaterThan(0);
    expect(toScreen(v, 0, -200).y).toBeLessThan(500);
    expect(toScreen(v, 600, 0).x).toBeLessThan(600);
  });

  it("zoom keeps the point under the cursor fixed", () => {
    const v = { scale: 0.4, originX: 50, originY: 200 };
    const before = toGlyph(v, 220, 120);
    const after = toGlyph(zoomAt(v, 2, 220, 120), 220, 120);
    expect(after.x).toBeCloseTo(before.x);
    expect(after.y).toBeCloseTo(before.y);
  });

  it("snaps to the grid step and reports bounds", () => {
    expect(snap(74, 50)).toBe(50);
    expect(snap(76, 50)).toBe(100);
    expect(glyphBounds({ unicode: 1, name: "a", advanceWidth: 5, contours: [] })).toBeNull();
    expect(
      glyphBounds({
        unicode: 1,
        name: "a",
        advanceWidth: 5,
        contours: [{ closed: true, points: [{ x: 10, y: 0 }, { x: 90, y: 5 }] }],
      }),
    ).toEqual({ xMin: 10, xMax: 90 });
  });
});
