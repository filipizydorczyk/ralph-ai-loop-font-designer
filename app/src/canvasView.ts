import type { Glyph, Metrics } from "../shared/model.js";

/** Screen px per font unit, plus the screen position of the glyph origin (0,0). */
export interface View {
  scale: number;
  originX: number;
  originY: number;
}

export const MIN_SCALE = 0.02;
export const MAX_SCALE = 20;

export function clampScale(s: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
}

export function toScreen(v: View, x: number, y: number): { x: number; y: number } {
  return { x: v.originX + x * v.scale, y: v.originY - y * v.scale };
}

export function toGlyph(v: View, sx: number, sy: number): { x: number; y: number } {
  return { x: (sx - v.originX) / v.scale, y: (v.originY - sy) / v.scale };
}

/** View that fits the ascender..descender band and the advance width into a viewport. */
export function fitView(width: number, height: number, metrics: Metrics, advance: number): View {
  const pad = 0.12;
  const w = Math.max(advance, metrics.unitsPerEm * 0.3);
  const h = metrics.ascender - metrics.descender;
  const scale = clampScale(
    Math.min(width / (w * (1 + pad * 2)), height / (h * (1 + pad * 2))),
  );
  return {
    scale,
    originX: (width - advance * scale) / 2,
    originY: (height - h * scale) / 2 + metrics.ascender * scale,
  };
}

/** Zoom by `factor` keeping the glyph point under screen (sx, sy) fixed. */
export function zoomAt(v: View, factor: number, sx: number, sy: number): View {
  const scale = clampScale(v.scale * factor);
  const k = scale / v.scale;
  return { scale, originX: sx - (sx - v.originX) * k, originY: sy - (sy - v.originY) * k };
}

export function panBy(v: View, dx: number, dy: number): View {
  return { ...v, originX: v.originX + dx, originY: v.originY + dy };
}

export function gridStep(metrics: Metrics): number {
  return Math.max(1, Math.round(metrics.unitsPerEm / 20));
}

export function snap(value: number, step: number): number {
  return Math.round(value / step) * step;
}

/** Height of lowercase x if the variant has one, otherwise half an em. */
export function xHeightOf(glyphs: Glyph[], metrics: Metrics): number {
  const x = glyphs.find((g) => g.unicode === 120);
  let top = -Infinity;
  for (const c of x?.contours ?? []) for (const p of c.points) top = Math.max(top, p.y);
  return Number.isFinite(top) && top > 0 ? top : Math.round(metrics.unitsPerEm / 2);
}

/** Left/right extent of the outline's on-curve and handle points, or null when empty. */
export function glyphBounds(g: Glyph): { xMin: number; xMax: number } | null {
  let xMin = Infinity;
  let xMax = -Infinity;
  for (const c of g.contours)
    for (const p of c.points) {
      xMin = Math.min(xMin, p.x);
      xMax = Math.max(xMax, p.x);
    }
  return Number.isFinite(xMin) ? { xMin, xMax } : null;
}
