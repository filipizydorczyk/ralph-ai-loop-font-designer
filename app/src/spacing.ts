import type { Glyph } from "../shared/model.js";

export interface Bearings {
  lsb: number;
  rsb: number;
}

/** Horizontal extent of all points and handles, or null for an empty glyph. */
export function xExtent(g: Glyph): { min: number; max: number } | null {
  let min = Infinity;
  let max = -Infinity;
  for (const c of g.contours)
    for (const p of c.points)
      for (const v of [p, p.in, p.out]) {
        if (!v) continue;
        min = Math.min(min, v.x);
        max = Math.max(max, v.x);
      }
  return min <= max ? { min, max } : null;
}

/** Left/right side bearings; null when the glyph has no outline. */
export function bearingsOf(g: Glyph): Bearings | null {
  const e = xExtent(g);
  return e ? { lsb: e.min, rsb: g.advanceWidth - e.max } : null;
}

export function shiftX(g: Glyph, dx: number): Glyph {
  if (dx === 0) return g;
  const mv = <T extends { x: number; y: number }>(v: T): T => ({ ...v, x: v.x + dx });
  return {
    ...g,
    contours: g.contours.map((c) => ({
      ...c,
      points: c.points.map((p) => ({ ...p, x: p.x + dx, ...(p.in ? { in: mv(p.in) } : {}), ...(p.out ? { out: mv(p.out) } : {}) })),
    })),
  };
}

export function setAdvance(g: Glyph, advance: number): Glyph {
  return { ...g, advanceWidth: Math.max(0, advance) };
}

/** Moves the outline so the left bearing is `lsb`; the advance width stays. */
export function setLsb(g: Glyph, lsb: number): Glyph {
  const b = bearingsOf(g);
  return b ? shiftX(g, lsb - b.lsb) : g;
}

/** Changes the advance width so the right bearing is `rsb`; the outline stays. */
export function setRsb(g: Glyph, rsb: number): Glyph {
  const e = xExtent(g);
  return e ? setAdvance(g, e.max + rsb) : g;
}

/** Sets both bearings to `value`, keeping the outline shape. */
export function autoSpace(g: Glyph, value: number): Glyph {
  const e = xExtent(g);
  if (!e) return g;
  return setAdvance(shiftX(g, value - e.min), e.max - e.min + 2 * value);
}

/** Turns the edit that took `from` to `to` into a function applying the same shift and advance change to other glyphs. */
export function relativeSpacing(from: Glyph, to: Glyph): (g: Glyph) => Glyph {
  const a = xExtent(from);
  const b = xExtent(to);
  const dx = a && b ? b.min - a.min : 0;
  const dAdvance = to.advanceWidth - from.advanceWidth;
  return (g) => setAdvance(shiftX(g, dx), g.advanceWidth + dAdvance);
}
