import { describe, expect, it } from "vitest";
import type { Glyph } from "../shared/model.js";
import {
  addPointOnSegment,
  deleteSelection,
  isSmooth,
  isValidGlyph,
  moveSelection,
  nearestSegment,
  selectInRect,
  toggleSmooth,
} from "./pointEdit";

const square = (): Glyph => ({
  unicode: 65,
  name: "A",
  advanceWidth: 100,
  contours: [
    {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0 },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
    },
  ],
});

describe("pointEdit", () => {
  it("moves a point together with its handles", () => {
    const g = square();
    g.contours[0].points[1].out = { x: 120, y: 10 };
    const m = moveSelection(g, [{ c: 0, p: 1 }], 5, -5);
    expect(m.contours[0].points[1]).toMatchObject({ x: 105, y: -5, out: { x: 125, y: 5 } });
    expect(g.contours[0].points[1].x).toBe(100);
  });

  it("keeps a smooth point collinear when one handle moves", () => {
    const g = square();
    g.contours[0].points[1] = { x: 100, y: 0, in: { x: 80, y: 0 }, out: { x: 120, y: 0 } };
    expect(isSmooth(g.contours[0].points[1])).toBe(true);
    const m = moveSelection(g, [{ c: 0, p: 1, h: "out" }], 0, 20);
    expect(isSmooth(m.contours[0].points[1])).toBe(true);
    expect(m.contours[0].points[1].in!.y).toBeLessThan(0);
  });

  it("adds a point on a curved segment without changing the shape", () => {
    const g = square();
    g.contours[0].points[0].out = { x: 0, y: -50 };
    g.contours[0].points[1].in = { x: 100, y: -50 };
    const r = addPointOnSegment(g, 0, 0, 0.5)!;
    expect(r.glyph.contours[0].points).toHaveLength(5);
    expect(r.glyph.contours[0].points[1]).toMatchObject({ x: 50, y: -37.5 });
    expect(isValidGlyph(r.glyph)).toBe(true);
  });

  it("adds a point on the closing segment", () => {
    const r = addPointOnSegment(square(), 0, 3, 0.5)!;
    expect(r.index).toBe(4);
    expect(r.glyph.contours[0].points[4]).toMatchObject({ x: 0, y: 50 });
  });

  it("finds the nearest segment", () => {
    const hit = nearestSegment(square(), { x: 50, y: 2 }, 5);
    expect(hit).toMatchObject({ c: 0, p: 0 });
    expect(nearestSegment(square(), { x: 50, y: 50 }, 5)).toBeNull();
  });

  it("deletes points and drops degenerate contours", () => {
    const g = deleteSelection(square(), [{ c: 0, p: 2 }]);
    expect(g.contours[0].points).toHaveLength(3);
    expect(deleteSelection(g, [{ c: 0, p: 0 }]).contours).toHaveLength(0);
  });

  it("toggles corner and smooth", () => {
    const g = toggleSmooth(square(), [{ c: 0, p: 1 }]);
    expect(isSmooth(g.contours[0].points[1])).toBe(true);
    const back = toggleSmooth(g, [{ c: 0, p: 1 }]);
    expect(back.contours[0].points[1].in).toBeUndefined();
  });

  it("marquee selects points in a rectangle", () => {
    const s = selectInRect(square(), { x: -10, y: -10 }, { x: 110, y: 10 });
    expect(s.map((x) => x.p)).toEqual([0, 1]);
  });
});
