import { describe, expect, it } from "vitest";
import type { Glyph } from "../shared/model.js";
import { autoSpace, bearingsOf, relativeSpacing, setAdvance, setLsb, setRsb, xExtent } from "./spacing";

const g: Glyph = {
  unicode: 72,
  name: "H",
  advanceWidth: 600,
  contours: [
    {
      closed: true,
      points: [
        { x: 100, y: 0 },
        { x: 400, y: 0, out: { x: 450, y: 10 } },
        { x: 400, y: 700 },
      ],
    },
  ],
} as Glyph;

describe("spacing", () => {
  it("measures bearings including handles", () => {
    expect(xExtent(g)).toEqual({ min: 100, max: 450 });
    expect(bearingsOf(g)).toEqual({ lsb: 100, rsb: 150 });
  });
  it("changing LSB shifts the outline and keeps the advance", () => {
    const r = setLsb(g, 50);
    expect(r.advanceWidth).toBe(600);
    expect(r.contours[0].points[0].x).toBe(50);
    expect(r.contours[0].points[1].out?.x).toBe(400);
    expect(bearingsOf(r)).toEqual({ lsb: 50, rsb: 200 });
  });
  it("changing RSB changes the advance only", () => {
    const r = setRsb(g, 80);
    expect(r.advanceWidth).toBe(530);
    expect(r.contours).toEqual(g.contours);
  });
  it("advance never goes negative", () => {
    expect(setAdvance(g, -5).advanceWidth).toBe(0);
  });
  it("auto-space sets equal bearings", () => {
    const r = autoSpace(g, 40);
    expect(bearingsOf(r)).toEqual({ lsb: 40, rsb: 40 });
    expect(r.advanceWidth).toBe(430);
  });
  it("empty glyphs are untouched", () => {
    const e = { ...g, contours: [] };
    expect(bearingsOf(e)).toBeNull();
    expect(setLsb(e, 10)).toBe(e);
    expect(autoSpace(e, 10)).toBe(e);
  });
  it("relativeSpacing repeats a shift and advance change on other glyphs", () => {
    const other = { ...g, advanceWidth: 700 };
    const fn = relativeSpacing(g, setAdvance(setLsb(g, bearingsOf(g)!.lsb + 20), 650));
    const r = fn(other);
    expect(r.advanceWidth).toBe(750);
    expect(bearingsOf(r)!.lsb).toBe(bearingsOf(other)!.lsb + 20);
  });
});
