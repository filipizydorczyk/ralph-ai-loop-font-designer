import { describe, expect, it } from "vitest";
import type { Glyph } from "../shared/model.js";
import { glyphMatches, glyphPath, isMissing } from "./GlyphGrid";

const g = (unicode: number | null, name: string, contours: Glyph["contours"] = []): Glyph => ({
  unicode,
  name,
  advanceWidth: 500,
  contours,
});

describe("glyph search", () => {
  const a = g(0x41, "A");
  it("matches typed character, U+XXXX and name", () => {
    expect(glyphMatches(a, "A")).toBe(true);
    expect(glyphMatches(a, "B")).toBe(false);
    expect(glyphMatches(a, "u+0041")).toBe(true);
    expect(glyphMatches(a, "U+0042")).toBe(false);
    expect(glyphMatches(g(0xe9, "eacute"), "acute")).toBe(true);
  });
  it("treats blank queries as match-all", () => {
    expect(glyphMatches(a, "  ")).toBe(true);
  });
});

describe("glyph helpers", () => {
  it("flags empty non-whitespace glyphs as missing", () => {
    expect(isMissing(g(0x41, "A"))).toBe(true);
    expect(isMissing(g(0x20, "space"))).toBe(false);
  });
  it("builds a path with curves", () => {
    const d = glyphPath(
      g(0x4f, "O", [
        { closed: true, points: [{ x: 0, y: 0, out: { x: 0, y: 10 } }, { x: 10, y: 10 }] },
      ]),
    );
    expect(d).toBe("M0 0C0 10 10 10 10 10L0 0Z");
  });
});
