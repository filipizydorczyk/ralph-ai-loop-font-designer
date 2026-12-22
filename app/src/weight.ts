import ClipperLib from "clipper-lib";
import type { Contour, Glyph, Point, Vec2 } from "../shared/model.js";

export type WeightTool = "weight" | "slant" | "mirror-h" | "mirror-v";

export interface WeightParams {
  tool: WeightTool;
  /** Outline offset in font units: positive thickens, negative thins. */
  distance: number;
  /** Slant angle in degrees; positive leans right. */
  angle: number;
  active: boolean;
}

export const DEFAULT_WEIGHT: WeightParams = { tool: "weight", distance: 20, angle: 12, active: false };

/** Clipper works on integers, so coordinates are scaled up for sub-unit precision. */
const SCALE = 16;
const CURVE_STEPS = 16;

function bounds(g: Glyph): { minX: number; maxX: number; minY: number; maxY: number } | null {
  const v: Vec2[] = g.contours.flatMap((c) => c.points.flatMap((p) => [p, ...(p.in ? [p.in] : []), ...(p.out ? [p.out] : [])]));
  if (v.length === 0) return null;
  const xs = v.map((p) => p.x);
  const ys = v.map((p) => p.y);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
}

function mapVecs(g: Glyph, f: (v: Vec2) => Vec2): Glyph {
  return {
    ...g,
    contours: g.contours.map((c) => ({
      ...c,
      points: c.points.map((p): Point => {
        const next: Point = { ...p, ...f(p) };
        if (p.in) next.in = f(p.in);
        if (p.out) next.out = f(p.out);
        return next;
      }),
    })),
  };
}

/** Shears horizontally around the baseline (y = 0), so the baseline stays put. */
export function slantGlyph(g: Glyph, degrees: number): Glyph {
  if (degrees === 0) return g;
  const k = Math.tan((degrees * Math.PI) / 180);
  return mapVecs(g, (v) => ({ x: v.x + v.y * k, y: v.y }));
}

/** Reverses a contour's direction, keeping its shape (swaps in/out handles). */
function reverse(c: Contour): Contour {
  return { ...c, points: [...c.points].reverse().map((p): Point => ({ ...p, in: p.out, out: p.in })) };
}

/** Mirrors left-right about the advance-width center (spacing is preserved) or top-bottom about the outline's vertical center. */
export function mirrorGlyph(g: Glyph, axis: "h" | "v"): Glyph {
  const b = bounds(g);
  if (!b) return g;
  const f =
    axis === "h"
      ? (v: Vec2): Vec2 => ({ x: g.advanceWidth - v.x, y: v.y })
      : (v: Vec2): Vec2 => ({ x: v.x, y: b.minY + b.maxY - v.y });
  const m = mapVecs(g, f);
  // Mirroring flips winding; reverse so outer/inner contour directions keep the font's convention.
  return { ...m, contours: m.contours.map(reverse) };
}

function flatten(c: Contour): Vec2[] {
  const pts = c.points;
  const n = pts.length;
  const out: Vec2[] = [];
  const segs = c.closed ? n : n - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % n];
    out.push({ x: a.x, y: a.y });
    if (a.out || b.in) {
      const c1 = a.out ?? a;
      const c2 = b.in ?? b;
      for (let s = 1; s < CURVE_STEPS; s++) {
        const t = s / CURVE_STEPS;
        const u = 1 - t;
        out.push({
          x: u * u * u * a.x + 3 * u * u * t * c1.x + 3 * u * t * t * c2.x + t * t * t * b.x,
          y: u * u * u * a.y + 3 * u * u * t * c1.y + 3 * u * t * t * c2.y + t * t * t * b.y,
        });
      }
    }
  }
  if (!c.closed && n > 0) out.push({ x: pts[n - 1].x, y: pts[n - 1].y });
  return out;
}

/**
 * Expands (positive) or contracts (negative) the outline by `distance` font units using Clipper's polygon offsetting
 * with round joins. Limits: curves are flattened to polylines (16 segments each), so the result has only straight
 * segments; open contours are ignored; contours that fully collapse when thinning disappear.
 */
export function offsetGlyph(g: Glyph, distance: number): Glyph {
  if (distance === 0) return g;
  const closed = g.contours.filter((c) => c.closed && c.points.length >= 3);
  if (closed.length === 0) return g;
  const subject = closed.map((c) => flatten(c).map((v) => ({ X: Math.round(v.x * SCALE), Y: Math.round(v.y * SCALE) })));
  // Union first so overlaps merge and outer/hole orientations are normalised before offsetting.
  const clip = new ClipperLib.Clipper();
  clip.AddPaths(subject, ClipperLib.PolyType.ptSubject, true);
  const unioned: { X: number; Y: number }[][] = [];
  clip.Execute(ClipperLib.ClipType.ctUnion, unioned, ClipperLib.PolyFillType.pftNonZero, ClipperLib.PolyFillType.pftNonZero);
  const offset = new ClipperLib.ClipperOffset(2, 0.25 * SCALE);
  offset.AddPaths(unioned, ClipperLib.JoinType.jtRound, ClipperLib.EndType.etClosedPolygon);
  const result: { X: number; Y: number }[][] = [];
  offset.Execute(result, distance * SCALE);
  const contours: Contour[] = result
    .filter((path) => path.length >= 3)
    .map((path) => ({ closed: true, points: path.map((p): Point => ({ x: p.X / SCALE, y: p.Y / SCALE })) }));
  const open = g.contours.filter((c) => !(c.closed && c.points.length >= 3));
  return { ...g, contours: [...contours.map(roundPoints), ...open] };
}

function roundPoints(c: Contour): Contour {
  return { ...c, points: c.points.map((p) => ({ ...p, x: Math.round(p.x * 100) / 100, y: Math.round(p.y * 100) / 100 })) };
}

export function applyWeight(g: Glyph, p: WeightParams): Glyph {
  switch (p.tool) {
    case "weight":
      return offsetGlyph(g, p.distance);
    case "slant":
      return slantGlyph(g, p.angle);
    case "mirror-h":
      return mirrorGlyph(g, "h");
    case "mirror-v":
      return mirrorGlyph(g, "v");
  }
}
