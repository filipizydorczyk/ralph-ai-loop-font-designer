import { describe, expect, it } from "vitest";
import type { Variant } from "./model.js";
import { createVariant, removeVariant, uniqueStyleName } from "./variants.js";
import { variantToFont } from "./opentype-convert.js";
import { parse } from "./opentype.js";

const square = { closed: true, points: [{ x: 0, y: 0 }, { x: 0, y: 500 }, { x: 500, y: 500 }, { x: 500, y: 0 }] };
const regular: Variant = {
  style: "regular",
  familyName: "Test",
  styleName: "Regular",
  metrics: { unitsPerEm: 1000, ascender: 800, descender: -200 },
  glyphs: [{ unicode: 65, name: "A", advanceWidth: 600, contours: [square] }],
};

describe("variants", () => {
  it("creates independent copies", () => {
    const bold = createVariant(regular, { style: "bold", styleName: "Bold" });
    bold.glyphs[0].contours[0].points[0].x = 99;
    expect(regular.glyphs[0].contours[0].points[0].x).toBe(0);
    expect(bold.glyphs[0].advanceWidth).toBe(600);
  });

  it("can start blank, keeping the glyph set", () => {
    const blank = createVariant(regular, { style: "italic", styleName: "Italic", blank: true });
    expect(blank.glyphs.map((g) => g.name)).toEqual(["A"]);
    expect(blank.glyphs[0].contours).toEqual([]);
  });

  it("keeps style names unique and never removes the last variant", () => {
    expect(uniqueStyleName([regular], "regular")).toBe("regular 2");
    expect(uniqueStyleName([regular], "Regular", regular)).toBe("Regular");
    expect(removeVariant([regular], 0)).toHaveLength(1);
  });

  it("maps style to weight class and italic flags on export", () => {
    const roundTrip = (v: Variant) => parse(variantToFont(v).toArrayBuffer());
    const font = roundTrip(createVariant(regular, { style: "boldItalic", styleName: "Bold Italic" }));
    expect(font.tables.os2.usWeightClass).toBe(700);
    expect(font.tables.os2.fsSelection & 1).toBe(1);
    expect(font.tables.head.macStyle & 3).toBe(3);
    const plain = roundTrip(regular);
    expect(plain.tables.os2.usWeightClass).toBe(400);
    expect(plain.tables.head.macStyle & 3).toBe(0);
  });
});
