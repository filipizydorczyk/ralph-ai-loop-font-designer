import type { Glyph, Point, Vec2 } from "../shared/model.js";
import type { Sel } from "./pointEdit";

export interface TransformParams {
  dx: number;
  dy: number;
  /** Percent; 100 = unchanged. */
  scaleX: number;
  scaleY: number;
  /** Degrees, counter-clockwise in glyph space (y up). */
  rotate: number;
  /** Horizontal shear in degrees (positive leans right, like italic). */
  skew: number;
}

export const DEFAULT_TRANSFORM: TransformParams = { dx: 0, dy: 0, scaleX: 100, scaleY: 100, rotate: 0, skew: 0 };

export function isIdentity(t: TransformParams): boolean {
  return (Object.keys(DEFAULT_TRANSFORM) as (keyof TransformParams)[]).every((k) => t[k] === DEFAULT_TRANSFORM[k]);
}

/** Vectors a selection moves: a selected point carries its handles, a selected handle moves alone. No selection = everything. */
function targets(g: Glyph, sel: Sel[]): Vec2[] {
  const out: Vec2[] = [];
  g.contours.forEach((c, ci) =>
    c.points.forEach((p, pi) => {
      if (sel.length === 0 || sel.some((s) => s.c === ci && s.p === pi && !s.h)) out.push(p);
      else
        for (const h of ["in", "out"] as const) {
          const v = p[h];
          if (v && sel.some((s) => s.c === ci && s.p === pi && s.h === h)) out.push(v);
        }
    }),
  );
  return out;
}

/** Center of the bounding box of the transformed points; the pivot for scale, rotate and skew. */
export function pivotOf(g: Glyph, sel: Sel[]): Vec2 {
  const v = targets(g, sel);
  if (v.length === 0) return { x: 0, y: 0 };
  const xs = v.map((p) => p.x);
  const ys = v.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}

/** Maps a vector: scale, then skew, then rotate about `pivot`, then offset. */
export function transformVec(v: Vec2, t: TransformParams, pivot: Vec2): Vec2 {
  const rad = (d: number) => (d * Math.PI) / 180;
  const y = (v.y - pivot.y) * (t.scaleY / 100);
  const x = (v.x - pivot.x) * (t.scaleX / 100) + y * Math.tan(rad(t.skew));
  const cos = Math.cos(rad(t.rotate));
  const sin = Math.sin(rad(t.rotate));
  return { x: pivot.x + x * cos - y * sin + t.dx, y: pivot.y + x * sin + y * cos + t.dy };
}

/** Applies the transform to the selected points (or the whole glyph when `sel` is empty). */
export function transformGlyph(g: Glyph, sel: Sel[], t: TransformParams): Glyph {
  if (isIdentity(t)) return g;
  const pivot = pivotOf(g, sel);
  const f = (v: Vec2) => transformVec(v, t, pivot);
  return {
    ...g,
    contours: g.contours.map((c, ci) => ({
      ...c,
      points: c.points.map((p, pi): Point => {
        const whole = sel.length === 0 || sel.some((s) => s.c === ci && s.p === pi && !s.h);
        const next: Point = { ...p };
        if (whole) Object.assign(next, f(p));
        for (const h of ["in", "out"] as const) {
          const v = p[h];
          if (v && (whole || sel.some((s) => s.c === ci && s.p === pi && s.h === h))) next[h] = f(v);
        }
        return next;
      }),
    })),
  };
}
