import type { Variant, VariantStyle } from "./model.js";

export const STYLE_OPTIONS: { style: VariantStyle; label: string }[] = [
  { style: "regular", label: "Regular" },
  { style: "bold", label: "Bold" },
  { style: "italic", label: "Italic" },
  { style: "boldItalic", label: "Bold Italic" },
];

export const ITALIC_ANGLE = -12;

export function styleLabel(style: VariantStyle): string {
  return STYLE_OPTIONS.find((o) => o.style === style)?.label ?? "Regular";
}

/** Weight/italic flags that end up in the exported font (usWeightClass, italic bit). */
export function styleFlags(style: VariantStyle): { bold: boolean; italic: boolean; weightClass: number } {
  const bold = style === "bold" || style === "boldItalic";
  const italic = style === "italic" || style === "boldItalic";
  return { bold, italic, weightClass: bold ? 700 : 400 };
}

export function variantLabel(v: Variant): string {
  return v.styleName || styleLabel(v.style);
}

/** Make a name unique among the variants' style names by appending a number. */
export function uniqueStyleName(variants: Variant[], wanted: string, ignore?: Variant): string {
  const base = wanted.trim() || "Regular";
  const taken = new Set(variants.filter((v) => v !== ignore).map((v) => v.styleName.toLowerCase()));
  let name = base;
  for (let n = 2; taken.has(name.toLowerCase()); n++) name = `${base} ${n}`;
  return name;
}

/**
 * New variant based on an existing one: same metrics, glyph set and advance widths.
 * Outlines are deep-copied (or left empty when `blank`), so edits never leak between variants.
 */
export function createVariant(
  source: Variant,
  opts: { style: VariantStyle; styleName: string; blank?: boolean },
): Variant {
  return {
    ...structuredClone(source),
    style: opts.style,
    styleName: opts.styleName,
    glyphs: source.glyphs.map((g) => ({
      ...structuredClone(g),
      contours: opts.blank ? [] : structuredClone(g.contours),
    })),
  };
}

export function updateVariant(variants: Variant[], index: number, patch: Partial<Variant>): Variant[] {
  return variants.map((v, i) => (i === index ? { ...v, ...patch } : v));
}

export function removeVariant(variants: Variant[], index: number): Variant[] {
  return variants.length <= 1 ? variants : variants.filter((_, i) => i !== index);
}
