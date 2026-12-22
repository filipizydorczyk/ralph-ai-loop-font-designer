import type { Contour, Glyph, Point, Vec2 } from "../shared/model.js";
import type { Sel } from "./pointEdit";

export type ShapeTool = "round" | "sharpen" | "smooth" | "simplify";

export interface ShapeParams {
  tool: ShapeTool;
  /** Corner radius (round) / maximum rounded-corner size to collapse (sharpen), in font units. */
  radius: number;
  /** 0..1 smoothing strength. */
  strength: number;
  /** Maximum deviation allowed when removing points, in font units. */
  tolerance: number;
  active: boolean;
}

export const DEFAULT_SHAPE: ShapeParams = { tool: "round", radius: 40, strength: 0.5, tolerance: 4, active: false };

/** Circular-arc approximation factor for a cubic handle (exact for 90 degrees). */
const KAPPA = 0.5523;
const EPS = 1e-6;

const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a: Vec2, b: Vec2, t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
const same = (a: Vec2, b: Vec2) => dist(a, b) < EPS;

/** Applies `fn` to every contour; `inScope(c, p)` says whether point p of contour c is targeted (all points when `sel` is empty). */
function scopeOf(sel: Sel[]): (c: number, p: number) => boolean {
  if (sel.length === 0) return () => true;
  const keys = new Set(sel.map((s) => `${s.c}:${s.p}`));
  return (c, p) => keys.has(`${c}:${p}`);
}

function mapContours(g: Glyph, fn: (c: Contour, ci: number) => Contour): Glyph {
  return { ...g, contours: g.contours.map(fn) };
}

/** Rounds straight-line corners. Radius is clamped to half of each adjoining segment so neighbours never overlap. */
export function roundCorners(g: Glyph, sel: Sel[], radius: number): Glyph {
  if (radius <= 0) return g;
  const inScope = scopeOf(sel);
  return mapContours(g, (c, ci) => {
    const n = c.points.length;
    if (n < 3) return c;
    const out: Point[] = [];
    c.points.forEach((p, i) => {
      const prev = c.points[(i + n - 1) % n];
      const next = c.points[(i + 1) % n];
      const edge = c.closed || (i > 0 && i < n - 1);
      const straight = !p.in && !p.out && !prev.out && !next.in;
      if (!edge || !straight || !inScope(ci, i)) {
        out.push(p);
        return;
      }
      const dp = dist(p, prev);
      const dn = dist(p, next);
      const a = { x: p.x - prev.x, y: p.y - prev.y };
      const b = { x: next.x - p.x, y: next.y - p.y };
      const crossV = a.x * b.y - a.y * b.x;
      if (dp < EPS || dn < EPS || Math.abs(crossV) / (dp * dn) < 1e-3) {
        out.push(p);
        return;
      }
      const r = Math.min(radius, dp / 2, dn / 2);
      const p1 = lerp(p, prev, r / dp);
      const p2 = lerp(p, next, r / dn);
      out.push({ ...p1, out: lerp(p1, p, KAPPA) }, { ...p2, in: lerp(p2, p, KAPPA) });
    });
    return { ...c, points: out };
  });
}

function lineIntersection(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): Vec2 | null {
  const d1 = { x: a2.x - a1.x, y: a2.y - a1.y };
  const d2 = { x: b2.x - b1.x, y: b2.y - b1.y };
  const den = d1.x * d2.y - d1.y * d2.x;
  if (Math.abs(den) < EPS) return null;
  const t = ((b1.x - a1.x) * d2.y - (b1.y - a1.y) * d2.x) / den;
  return { x: a1.x + d1.x * t, y: a1.y + d1.y * t };
}

/**
 * Collapses short rounded corners (a curved segment no longer than `radius * 2` between two straight lines)
 * back into a sharp corner at the lines' intersection.
 */
export function sharpenCorners(g: Glyph, sel: Sel[], radius: number): Glyph {
  if (radius <= 0) return g;
  const inScope = scopeOf(sel);
  return mapContours(g, (c, ci) => {
    let pts = c.points;
    const limit = radius * 2;
    for (let guard = 0; guard < pts.length; guard++) {
      const n = pts.length;
      if (n <= 3) break;
      let done = true;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        if (!c.closed && j === 0) continue;
        const a = pts[i];
        const b = pts[j];
        const before = pts[(i + n - 1) % n];
        const after = pts[(j + 1) % n];
        if (!c.closed && (i === 0 || j === n - 1)) continue;
        if (!a.out || !b.in || a.in || b.out || before.out || after.in) continue;
        if (!inScope(ci, i) && !inScope(ci, j)) continue;
        if (dist(a, b) > limit) continue;
        const hit = lineIntersection(before, a, b, after);
        if (!hit) continue;
        // The corner must lie beyond both points, otherwise the lines diverge.
        const fwdA = (hit.x - a.x) * (a.x - before.x) + (hit.y - a.y) * (a.y - before.y);
        const bwdB = (hit.x - b.x) * (after.x - b.x) + (hit.y - b.y) * (after.y - b.y);
        if (fwdA < 0 || bwdB > 0 || dist(hit, a) > limit * 2 || dist(hit, b) > limit * 2) continue;
        const next = pts.filter((_, k) => k !== i && k !== j);
        const at = Math.min(i, j) === 0 && i > j ? next.length : Math.min(i, j);
        next.splice(at, 0, { x: hit.x, y: hit.y });
        pts = next;
        done = false;
        break;
      }
      if (done) break;
    }
    return pts === c.points ? c : { ...c, points: pts };
  });
}

/**
 * Smooths curve points: handles are blended toward a Catmull-Rom style tangent by `strength` (0 = unchanged, 1 = fully smoothed).
 * Only points that already have a handle are touched, so straight corners stay sharp.
 */
export function smoothCurve(g: Glyph, sel: Sel[], strength: number): Glyph {
  const s = Math.min(1, Math.max(0, strength));
  if (s === 0) return g;
  const inScope = scopeOf(sel);
  return mapContours(g, (c, ci) => {
    const n = c.points.length;
    if (n < 3) return c;
    const points = c.points.map((p, i) => {
      if (!inScope(ci, i) || (!p.in && !p.out)) return p;
      if (!c.closed && (i === 0 || i === n - 1)) return p;
      const prev = c.points[(i + n - 1) % n];
      const next = c.points[(i + 1) % n];
      const tx = next.x - prev.x;
      const ty = next.y - prev.y;
      const len = Math.hypot(tx, ty);
      if (len < EPS) return p;
      const u = { x: tx / len, y: ty / len };
      const lOut = dist(p, next) / 3;
      const lIn = dist(p, prev) / 3;
      const idealOut = { x: p.x + u.x * lOut, y: p.y + u.y * lOut };
      const idealIn = { x: p.x - u.x * lIn, y: p.y - u.y * lIn };
      return { ...p, out: lerp(p.out ?? p, idealOut, s), in: lerp(p.in ?? p, idealIn, s) };
    });
    return { ...c, points };
  });
}

function segmentDistance(p: Vec2, a: Vec2, b: Vec2): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const l2 = dx * dx + dy * dy;
  if (l2 < EPS) return dist(p, a);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / l2));
  return dist(p, { x: a.x + t * dx, y: a.y + t * dy });
}

/**
 * Removes on-curve points between straight segments when they deviate at most `tolerance` from the line joining their neighbours.
 * Open/closed state is untouched and a closed contour never drops below 3 points.
 */
export function simplify(g: Glyph, sel: Sel[], tolerance: number): Glyph {
  if (tolerance < 0) return g;
  const inScope = scopeOf(sel);
  return mapContours(g, (c, ci) => {
    const minPoints = c.closed ? 3 : 2;
    // Track original indices so scope stays valid while removing.
    let items = c.points.map((p, i) => ({ p, i }));
    for (;;) {
      const n = items.length;
      if (n <= minPoints) break;
      let best = -1;
      let bestDev = Infinity;
      for (let k = 0; k < n; k++) {
        if (!c.closed && (k === 0 || k === n - 1)) continue;
        const { p, i } = items[k];
        const prev = items[(k + n - 1) % n].p;
        const next = items[(k + 1) % n].p;
        if (!inScope(ci, i) || p.in || p.out || prev.out || next.in) continue;
        const dev = same(prev, next) ? dist(p, prev) : segmentDistance(p, prev, next);
        if (dev <= tolerance && dev < bestDev) {
          best = k;
          bestDev = dev;
        }
      }
      if (best < 0) break;
      items = items.filter((_, k) => k !== best);
    }
    return items.length === c.points.length ? c : { ...c, points: items.map((x) => x.p) };
  });
}

export function applyShape(g: Glyph, sel: Sel[], p: ShapeParams): Glyph {
  switch (p.tool) {
    case "round":
      return roundCorners(g, sel, p.radius);
    case "sharpen":
      return sharpenCorners(g, sel, p.radius);
    case "smooth":
      return smoothCurve(g, sel, p.strength);
    case "simplify":
      return simplify(g, sel, p.tolerance);
  }
}
