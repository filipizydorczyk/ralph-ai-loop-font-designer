import { describe, expect, it } from "vitest";
import type { Glyph } from "../shared/model.js";
import { DEFAULT_TRANSFORM, isIdentity, transformGlyph } from "./transform";

const g: Glyph = {
  name: "sq",
  advanceWidth: 100,
  contours: [
    {
      closed: true,
      points: [
        { x: 0, y: 0 },
        { x: 100, y: 0, out: { x: 120, y: 0 } },
        { x: 100, y: 100 },
        { x: 0, y: 100 },
      ],
    },
  ],
} as Glyph;

const t = (p: Partial<typeof DEFAULT_TRANSFORM>) => ({ ...DEFAULT_TRANSFORM, ...p });
const pts = (x: Glyph) => x.contours[0].points;

describe("transformGlyph", () => {
  it("is identity by default and returns the same glyph", () => {
    expect(isIdentity(DEFAULT_TRANSFORM)).toBe(true);
    expect(transformGlyph(g, [], DEFAULT_TRANSFORM)).toBe(g);
  });

  it("offsets the whole glyph including handles", () => {
    const r = transformGlyph(g, [], t({ dx: 10, dy: -5 }));
    expect(pts(r)[1]).toMatchObject({ x: 110, y: -5, out: { x: 130, y: -5 } });
  });

  it("scales about the center of the target bounds", () => {
    const r = transformGlyph(g, [], t({ scaleX: 200, scaleY: 50 }));
    expect(pts(r)[0]).toMatchObject({ x: -50, y: 25 });
    expect(pts(r)[2]).toMatchObject({ x: 150, y: 75 });
  });

  it("rotates 90 degrees counter-clockwise about the center", () => {
    const r = transformGlyph(g, [], t({ rotate: 90 }));
    expect(pts(r)[0].x).toBeCloseTo(100);
    expect(pts(r)[0].y).toBeCloseTo(0);
  });

  it("skews horizontally, keeping the pivot row fixed", () => {
    const r = transformGlyph(g, [], t({ skew: 45 }));
    expect(pts(r)[0].x).toBeCloseTo(-50);
    expect(pts(r)[3].x).toBeCloseTo(50);
  });

  it("only moves selected points and leaves others untouched", () => {
    const r = transformGlyph(g, [{ c: 0, p: 2 }], t({ dx: 7 }));
    expect(pts(r)[2].x).toBe(107);
    expect(pts(r)[1]).toEqual(pts(g)[1]);
  });

  it("moves only a selected handle", () => {
    const r = transformGlyph(g, [{ c: 0, p: 1, h: "out" }], t({ dy: 4 }));
    expect(pts(r)[1]).toMatchObject({ x: 100, y: 0, out: { x: 120, y: 4 } });
  });
});
