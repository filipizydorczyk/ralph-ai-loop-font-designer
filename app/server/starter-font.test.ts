import { describe, expect, it } from "vitest";
import { loadStarterVariant } from "./starter-font.js";

describe("starter font", () => {
  it("covers basic Latin with outlines and advance widths", async () => {
    const variant = await loadStarterVariant();
    const byCode = new Map(variant.glyphs.map((g) => [g.unicode, g]));
    const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
    for (const ch of chars) {
      const g = byCode.get(ch.codePointAt(0)!);
      expect(g, ch).toBeDefined();
      expect(g!.advanceWidth, ch).toBeGreaterThan(0);
      expect(g!.contours.length, ch).toBeGreaterThan(0);
    }
    const a = byCode.get(65)!;
    expect(a.contours[0].points.length).toBeGreaterThan(2);
    const kinds = variant.glyphs
      .flatMap((g) => g.contours)
      .flatMap((c) => c.points);
    expect(kinds.some((p) => p.in || p.out)).toBe(true);
  });
});
