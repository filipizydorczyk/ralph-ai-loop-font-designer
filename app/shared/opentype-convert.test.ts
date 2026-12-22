import { describe, expect, it } from "vitest";
import { Font, Glyph, Path, parse } from "opentype.js";
import { fontToVariant, variantToFont } from "./opentype-convert.js";
import { deserializeProject, serializeProject, type Project } from "./model.js";

function makeFont(): Font {
  const square = new Path();
  square.moveTo(100, 0);
  square.lineTo(100, 700);
  square.lineTo(500, 700);
  square.lineTo(500, 0);
  square.close();

  const round = new Path();
  round.moveTo(0, 0);
  round.curveTo(0, 400, 400, 400, 400, 0);
  round.quadTo(200, -200, 0, 0);
  round.close();

  return new Font({
    familyName: "Test",
    styleName: "Regular",
    unitsPerEm: 1000,
    ascender: 800,
    descender: -200,
    glyphs: [
      new Glyph({ name: ".notdef", advanceWidth: 500, path: new Path() }),
      new Glyph({ name: "A", unicode: 65, advanceWidth: 600, path: square }),
      new Glyph({ name: "B", unicode: 66, advanceWidth: 450, path: round }),
      new Glyph({ name: "space", unicode: 32, advanceWidth: 300, path: new Path() }),
    ],
  });
}

describe("opentype <-> model round trip", () => {
  it("keeps glyph count, advance widths and metrics", () => {
    const variant = fontToVariant(makeFont());
    expect(variant.glyphs).toHaveLength(4);
    expect(variant.metrics).toEqual({ unitsPerEm: 1000, ascender: 800, descender: -200 });

    const rebuilt = variantToFont(variant);
    expect(rebuilt.glyphs.length).toBe(4);
    const widths = (f: Font) =>
      Array.from({ length: f.glyphs.length }, (_, i) => f.glyphs.get(i).advanceWidth);
    expect(widths(rebuilt)).toEqual([500, 600, 450, 300]);
  });

  it("models contours with Bézier handles and survives binary parsing", () => {
    const variant = fontToVariant(makeFont());
    const a = variant.glyphs.find((g) => g.name === "A")!;
    expect(a.contours).toHaveLength(1);
    expect(a.contours[0].points).toHaveLength(4);
    expect(a.contours[0].closed).toBe(true);
    const b = variant.glyphs.find((g) => g.name === "B")!;
    expect(b.contours[0].points[0].out).toEqual({ x: 0, y: 400 });

    const buffer = variantToFont(variant).toArrayBuffer();
    const parsed = fontToVariant(parse(buffer));
    expect(parsed.glyphs).toHaveLength(4);
    expect(parsed.glyphs.map((g) => g.advanceWidth)).toEqual([500, 600, 450, 300]);
  });

  it("adds a .notdef glyph when missing", () => {
    const variant = fontToVariant(makeFont());
    variant.glyphs = variant.glyphs.filter((g) => g.name !== ".notdef");
    expect(variantToFont(variant).glyphs.get(0).name).toBe(".notdef");
  });
});

describe("project serialization", () => {
  it("round-trips through JSON", () => {
    const project: Project = {
      id: "p1",
      name: "Demo",
      createdAt: "2026-01-01T00:00:00Z",
      updatedAt: "2026-01-01T00:00:00Z",
      source: { kind: "bundled", name: "Starter" },
      license: { name: "OFL-1.1" },
      variants: [fontToVariant(makeFont())],
    };
    expect(deserializeProject(serializeProject(project))).toEqual(project);
    expect(() => deserializeProject("{}")).toThrow();
  });
});
