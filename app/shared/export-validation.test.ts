import { describe, expect, it } from "vitest";
import { hasBlockers, validateVariant, type IssueRule } from "./export-validation.js";
import type { Contour, Glyph, Project, Variant } from "./model.js";

const square: Contour = {
  closed: true,
  points: [
    { x: 0, y: 0 },
    { x: 100, y: 0 },
    { x: 100, y: 100 },
  ],
};
const g = (name: string, unicode: number | null, contours: Contour[] = [square], advanceWidth = 500): Glyph => ({
  name,
  unicode,
  contours,
  advanceWidth,
});
const meta: Pick<Project, "license" | "copyright"> = { license: { name: "OFL" }, copyright: "(c) Me" };
const variant = (glyphs: Glyph[], over: Partial<Variant> = {}): Variant => ({
  style: "regular",
  familyName: "Fam",
  styleName: "Regular",
  metrics: { unitsPerEm: 1000, ascender: 800, descender: -200 },
  glyphs,
  ...over,
});
const good = () => [g(".notdef", null), g("space", 0x20, []), g("A", 0x41)];
const rules = (v: Variant, m = meta): IssueRule[] => validateVariant(v, m).map((i) => i.rule);

describe("validateVariant", () => {
  it("passes a valid variant", () => {
    expect(validateVariant(variant(good()), meta)).toEqual([]);
    expect(hasBlockers([])).toBe(false);
  });
  it("requires .notdef", () => {
    expect(rules(variant(good().slice(1)))).toEqual(["notdef"]);
  });
  it("requires a space glyph", () => {
    expect(rules(variant([g(".notdef", null), g("A", 0x41)]))).toEqual(["space"]);
  });
  it("rejects invalid unicode", () => {
    const issues = validateVariant(variant([...good(), g("X", 0x110000)]), meta);
    expect(issues.map((i) => i.rule)).toEqual(["unicode-invalid"]);
    expect(issues[0].glyph).toBe("X");
  });
  it("rejects duplicate unicode and links the second glyph", () => {
    const issues = validateVariant(variant([...good(), g("A.alt", 0x41)]), meta);
    expect(issues.map((i) => i.rule)).toEqual(["unicode-duplicate"]);
    expect(issues[0].glyph).toBe("A.alt");
    expect(hasBlockers(issues)).toBe(true);
  });
  it("rejects open contours", () => {
    const open = g("B", 0x42, [{ ...square, closed: false }]);
    expect(rules(variant([...good(), open]))).toEqual(["open-contour"]);
  });
  it("rejects empty non-space glyphs but allows empty space", () => {
    expect(rules(variant([...good(), g("C", 0x43, [])]))).toEqual(["empty-glyph"]);
    expect(rules(variant([...good(), g("nbsp", 0xa0, [])]))).toEqual([]);
    expect(rules(variant([...good(), g(".null", 0, [])]))).toEqual([]);
  });
  it("rejects negative advance widths", () => {
    expect(rules(variant([...good(), g("D", 0x44, [square], -1)]))).toEqual(["advance-width"]);
  });
  it("requires family and style names", () => {
    expect(rules(variant(good(), { familyName: " ", styleName: "" }))).toEqual(["family-name", "style-name"]);
  });
  it("warns, not blocks, on missing license and copyright", () => {
    const issues = validateVariant(variant(good()), { license: { name: "" } });
    expect(issues.map((i) => i.rule)).toEqual(["license", "copyright"]);
    expect(hasBlockers(issues)).toBe(false);
  });
});
