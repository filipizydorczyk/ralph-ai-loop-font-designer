import { Font, Glyph as OtGlyph, Path } from "./opentype.js";
import { ITALIC_ANGLE, styleFlags } from "./variants.js";
import type {
  Contour,
  Glyph,
  Metrics,
  Variant,
  VariantStyle,
} from "./model.js";

const round = (n: number) => Math.round(n * 1000) / 1000;

function glyphToContours(path: { commands: PathCommandLike[] }): Contour[] {
  const contours: Contour[] = [];
  let current: Contour | null = null;

  const finish = (closed: boolean) => {
    if (!current) return;
    current.closed = closed;
    const pts = current.points;
    const first = pts[0];
    const last = pts[pts.length - 1];
    // A closing segment that returns to the start duplicates the first point.
    if (closed && pts.length > 1 && last.x === first.x && last.y === first.y) {
      if (last.in) first.in = last.in;
      pts.pop();
    }
    if (pts.length > 0) contours.push(current);
    current = null;
  };

  for (const cmd of path.commands) {
    switch (cmd.type) {
      case "M":
        finish(false);
        current = { points: [{ x: cmd.x, y: cmd.y }], closed: false };
        break;
      case "L":
        current?.points.push({ x: cmd.x, y: cmd.y });
        break;
      case "C": {
        if (!current) break;
        const prev = current.points[current.points.length - 1];
        prev.out = { x: cmd.x1, y: cmd.y1 };
        current.points.push({
          x: cmd.x,
          y: cmd.y,
          in: { x: cmd.x2, y: cmd.y2 },
        });
        break;
      }
      case "Q": {
        if (!current) break;
        const prev = current.points[current.points.length - 1];
        // Elevate the quadratic segment to a cubic.
        prev.out = {
          x: round(prev.x + (2 / 3) * (cmd.x1 - prev.x)),
          y: round(prev.y + (2 / 3) * (cmd.y1 - prev.y)),
        };
        current.points.push({
          x: cmd.x,
          y: cmd.y,
          in: {
            x: round(cmd.x + (2 / 3) * (cmd.x1 - cmd.x)),
            y: round(cmd.y + (2 / 3) * (cmd.y1 - cmd.y)),
          },
        });
        break;
      }
      case "Z":
        finish(true);
        break;
    }
  }
  finish(false);
  return contours;
}

type PathCommandLike =
  | { type: "M" | "L"; x: number; y: number }
  | { type: "C"; x1: number; y1: number; x2: number; y2: number; x: number; y: number }
  | { type: "Q"; x1: number; y1: number; x: number; y: number }
  | { type: "Z" };

export function glyphToPath(glyph: Glyph): Path {
  const path = new Path();
  for (const contour of glyph.contours) {
    const pts = contour.points;
    if (pts.length === 0) continue;
    path.moveTo(pts[0].x, pts[0].y);
    const segmentCount = contour.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < segmentCount; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (a.out || b.in) {
        const c1 = a.out ?? a;
        const c2 = b.in ?? b;
        path.curveTo(c1.x, c1.y, c2.x, c2.y, b.x, b.y);
      } else {
        path.lineTo(b.x, b.y);
      }
    }
    if (contour.closed) path.close();
  }
  return path;
}

type NameKey = "fontFamily" | "fontSubfamily";

// opentype.js 2.x groups parsed names by platform; older typings expose them flat.
function nameOf(font: Font, key: NameKey): string | undefined {
  const names = font.names as unknown as Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  for (const group of [names, names.windows, names.unicode, names.macintosh]) {
    const value = group?.[key]?.en;
    if (typeof value === "string" && value) return value;
  }
  return undefined;
}

function styleFromNames(font: Font): VariantStyle {
  const style = (nameOf(font, "fontSubfamily") ?? "").toLowerCase();
  const bold = style.includes("bold");
  const italic = style.includes("italic") || style.includes("oblique");
  if (bold && italic) return "boldItalic";
  if (bold) return "bold";
  if (italic) return "italic";
  return "regular";
}

/** Convert an opentype.js Font into the internal Variant model. */
export function fontToVariant(font: Font): Variant {
  const glyphs: Glyph[] = [];
  for (let i = 0; i < font.glyphs.length; i++) {
    const g = font.glyphs.get(i);
    glyphs.push({
      unicode: g.unicode ?? null,
      name: g.name ?? `glyph${i}`,
      advanceWidth: g.advanceWidth ?? 0,
      contours: glyphToContours(g.path as unknown as { commands: PathCommandLike[] }),
    });
  }
  const metrics: Metrics = {
    unitsPerEm: font.unitsPerEm,
    ascender: font.ascender,
    descender: font.descender,
  };
  return {
    style: styleFromNames(font),
    familyName: nameOf(font, "fontFamily") ?? "Untitled",
    styleName: nameOf(font, "fontSubfamily") ?? "Regular",
    metrics,
    glyphs,
  };
}

/** Optional name-table text written into exported fonts. */
export interface FontNameMeta {
  copyright?: string;
  license?: string;
  licenseURL?: string;
}

/** Convert an internal Variant back into an opentype.js Font. */
export function variantToFont(variant: Variant, meta: FontNameMeta = {}): Font {
  const glyphs = variant.glyphs.map(
    (g) =>
      new OtGlyph({
        name: g.name,
        unicode: g.unicode ?? undefined,
        advanceWidth: g.advanceWidth,
        path: glyphToPath(g),
      }),
  );
  // opentype.js requires .notdef at index 0.
  if (!glyphs.some((g) => g.name === ".notdef")) {
    glyphs.unshift(
      new OtGlyph({
        name: ".notdef",
        advanceWidth: Math.round(variant.metrics.unitsPerEm / 2),
        path: new Path(),
      }),
    );
  }
  const flags = styleFlags(variant.style);
  // The installed typings lag behind opentype.js 2.x and lack weightClass/italicAngle.
  const options = {
    familyName: variant.familyName,
    styleName: variant.styleName,
    weightClass: flags.weightClass,
    italicAngle: flags.italic ? ITALIC_ANGLE : 0,
    unitsPerEm: variant.metrics.unitsPerEm,
    ascender: variant.metrics.ascender,
    descender: variant.metrics.descender,
    ...meta,
    glyphs,
  };
  return new Font(options as unknown as ConstructorParameters<typeof Font>[0]);
}
