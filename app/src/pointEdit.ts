import type { Contour, Glyph, Point, Vec2 } from "../shared/model.js";

/** A selected on-curve point (no `h`) or one of its Bézier handles. */
export interface Sel {
  c: number;
  p: number;
  h?: "in" | "out";
}

export const selKey = (s: Sel) => `${s.c}:${s.p}:${s.h ?? "pt"}`;

const EPS = 1e-6;

function cross(a: Vec2, b: Vec2): number {
  return a.x * b.y - a.y * b.x;
}

/** True when both handles exist and lie on one line through the point. */
export function isSmooth(p: Point): boolean {
  if (!p.in || !p.out) return false;
  const a = { x: p.in.x - p.x, y: p.in.y - p.y };
  const b = { x: p.out.x - p.x, y: p.out.y - p.y };
  const la = Math.hypot(a.x, a.y);
  const lb = Math.hypot(b.x, b.y);
  if (la < EPS || lb < EPS) return false;
  return Math.abs(cross(a, b)) / (la * lb) < 1e-3 && a.x * b.x + a.y * b.y < 0;
}

function mapContour(g: Glyph, ci: number, fn: (c: Contour) => Contour): Glyph {
  return { ...g, contours: g.contours.map((c, i) => (i === ci ? fn(c) : c)) };
}

/** Moves the selection by (dx, dy). Moving a point carries its handles; moving a handle of a smooth point keeps the opposite handle collinear. */
export function moveSelection(g: Glyph, sel: Sel[], dx: number, dy: number): Glyph {
  if (sel.length === 0 || (dx === 0 && dy === 0)) return g;
  const byContour = new Map<number, Sel[]>();
  for (const s of sel) byContour.set(s.c, [...(byContour.get(s.c) ?? []), s]);
  let out = g;
  for (const [ci, list] of byContour) {
    const movedPoints = new Set(list.filter((s) => !s.h).map((s) => s.p));
    out = mapContour(out, ci, (c) => ({
      ...c,
      points: c.points.map((pt, pi) => {
        if (movedPoints.has(pi)) {
          return {
            ...pt,
            x: pt.x + dx,
            y: pt.y + dy,
            ...(pt.in ? { in: { x: pt.in.x + dx, y: pt.in.y + dy } } : {}),
            ...(pt.out ? { out: { x: pt.out.x + dx, y: pt.out.y + dy } } : {}),
          };
        }
        const hs = list.filter((s) => s.p === pi && s.h);
        if (hs.length === 0) return pt;
        const wasSmooth = isSmooth(pt);
        const next: Point = { ...pt };
        for (const s of hs) {
          const h = s.h as "in" | "out";
          const cur = pt[h];
          if (cur) next[h] = { x: cur.x + dx, y: cur.y + dy };
        }
        if (wasSmooth && hs.length === 1) {
          const h = hs[0].h as "in" | "out";
          const other = h === "in" ? "out" : "in";
          const moved = next[h]!;
          const old = pt[other]!;
          const len = Math.hypot(old.x - pt.x, old.y - pt.y);
          const dir = { x: pt.x - moved.x, y: pt.y - moved.y };
          const dl = Math.hypot(dir.x, dir.y);
          if (dl > EPS) next[other] = { x: pt.x + (dir.x / dl) * len, y: pt.y + (dir.y / dl) * len };
        }
        return next;
      }),
    }));
  }
  return out;
}

export function setPointPosition(g: Glyph, sel: Sel, x: number, y: number): Glyph {
  const pt = g.contours[sel.c]?.points[sel.p];
  if (!pt) return g;
  const cur = sel.h ? pt[sel.h] : pt;
  if (!cur) return g;
  return moveSelection(g, [sel], x - cur.x, y - cur.y);
}

function lerp(a: Vec2, b: Vec2, t: number): Vec2 {
  return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
}

/** Evaluates segment pi -> pi+1 of a contour at t. */
export function segmentAt(c: Contour, pi: number, t: number): Vec2 {
  const p0 = c.points[pi];
  const p1 = c.points[(pi + 1) % c.points.length];
  const a = p0.out ?? p0;
  const b = p1.in ?? p1;
  const ab = lerp(p0, a, t);
  const bc = lerp(a, b, t);
  const cd = lerp(b, p1, t);
  return lerp(lerp(ab, bc, t), lerp(bc, cd, t), t);
}

/** Splits segment pi -> pi+1 at t, keeping the outline shape (de Casteljau). Returns the glyph and the new point's index. */
export function addPointOnSegment(g: Glyph, ci: number, pi: number, t: number): { glyph: Glyph; index: number } | null {
  const c = g.contours[ci];
  if (!c || c.points.length < 2 || t <= 0 || t >= 1) return null;
  const n = c.points.length;
  const p0 = c.points[pi];
  const p1 = c.points[(pi + 1) % n];
  let np: Point;
  let newP0: Point = p0;
  let newP1: Point = p1;
  if (!p0.out && !p1.in) {
    np = { ...lerp(p0, p1, t) };
  } else {
    const a = p0.out ?? p0;
    const b = p1.in ?? p1;
    const ab = lerp(p0, a, t);
    const bc = lerp(a, b, t);
    const cd = lerp(b, p1, t);
    const abc = lerp(ab, bc, t);
    const bcd = lerp(bc, cd, t);
    const m = lerp(abc, bcd, t);
    np = { x: m.x, y: m.y, in: abc, out: bcd };
    newP0 = { ...p0, ...(p0.out ? { out: ab } : {}) };
    newP1 = { ...p1, ...(p1.in ? { in: cd } : {}) };
  }
  const points = [...c.points];
  points[pi] = newP0;
  const nextIdx = (pi + 1) % n;
  points[nextIdx] = newP1;
  const insertAt = pi + 1;
  points.splice(insertAt, 0, np);
  // Wrap-around segment: the new point belongs at the end, and index shifts for the first point.
  const glyph = mapContour(g, ci, (cc) => ({ ...cc, points }));
  return { glyph, index: insertAt };
}

/** Finds the segment nearest to a glyph-space position within maxDist. */
export function nearestSegment(
  g: Glyph,
  pos: Vec2,
  maxDist: number,
): { c: number; p: number; t: number } | null {
  const found: { c: number; p: number; t: number; d: number }[] = [];
  g.contours.forEach((c, ci) => {
    const n = c.points.length;
    if (n < 2) return;
    const segs = c.closed ? n : n - 1;
    for (let pi = 0; pi < segs; pi++) {
      const steps = 24;
      for (let i = 0; i <= steps; i++) {
        const t = i / steps;
        const q = segmentAt(c, pi, t);
        const d = Math.hypot(q.x - pos.x, q.y - pos.y);
        if (d <= maxDist) found.push({ c: ci, p: pi, t, d });
      }
    }
  });
  const best = found.sort((a, b) => a.d - b.d)[0];
  return best ? { c: best.c, p: best.p, t: Math.min(0.95, Math.max(0.05, best.t)) } : null;
}

/** Deletes selected on-curve points; contours left with fewer than 3 points are removed. Handle-only selections retract that handle. */
export function deleteSelection(g: Glyph, sel: Sel[]): Glyph {
  const drop = new Set(sel.filter((s) => !s.h).map((s) => `${s.c}:${s.p}`));
  const handles = sel.filter((s) => s.h && !drop.has(`${s.c}:${s.p}`));
  const contours: Contour[] = [];
  g.contours.forEach((c, ci) => {
    let points = c.points.map((pt, pi) => {
      const hs = handles.filter((s) => s.c === ci && s.p === pi);
      if (hs.length === 0) return pt;
      const next: Point = { ...pt };
      for (const s of hs) delete next[s.h as "in" | "out"];
      return next;
    });
    points = points.filter((_, pi) => !drop.has(`${ci}:${pi}`));
    if (points.length >= 3 || (!c.closed && points.length >= 2)) contours.push({ ...c, points });
  });
  return { ...g, contours };
}

/** Smooth -> corner retracts both handles; corner -> smooth aligns handles to the neighbour direction. */
export function toggleSmooth(g: Glyph, sel: Sel[]): Glyph {
  let out = g;
  const seen = new Set<string>();
  for (const s of sel) {
    const k = `${s.c}:${s.p}`;
    if (seen.has(k)) continue;
    seen.add(k);
    out = mapContour(out, s.c, (c) => {
      const n = c.points.length;
      const pt = c.points[s.p];
      if (!pt) return c;
      const prev = c.points[(s.p - 1 + n) % n];
      const next = c.points[(s.p + 1) % n];
      let np: Point;
      if (isSmooth(pt)) {
        np = { x: pt.x, y: pt.y };
      } else {
        const t = { x: next.x - prev.x, y: next.y - prev.y };
        const tl = Math.hypot(t.x, t.y);
        if (tl < EPS) return c;
        const u = { x: t.x / tl, y: t.y / tl };
        const lo = Math.hypot(next.x - pt.x, next.y - pt.y) / 3;
        const li = Math.hypot(pt.x - prev.x, pt.y - prev.y) / 3;
        np = {
          x: pt.x,
          y: pt.y,
          in: { x: pt.x - u.x * li, y: pt.y - u.y * li },
          out: { x: pt.x + u.x * lo, y: pt.y + u.y * lo },
        };
      }
      return { ...c, points: c.points.map((q, i) => (i === s.p ? np : q)) };
    });
  }
  return out;
}

/** Selections whose point or handle lies inside the glyph-space rectangle. */
export function selectInRect(g: Glyph, a: Vec2, b: Vec2): Sel[] {
  const x0 = Math.min(a.x, b.x);
  const x1 = Math.max(a.x, b.x);
  const y0 = Math.min(a.y, b.y);
  const y1 = Math.max(a.y, b.y);
  const inside = (v: Vec2) => v.x >= x0 && v.x <= x1 && v.y >= y0 && v.y <= y1;
  const out: Sel[] = [];
  g.contours.forEach((c, ci) =>
    c.points.forEach((p, pi) => {
      if (inside(p)) out.push({ c: ci, p: pi });
    }),
  );
  return out;
}

/** A contour is valid when every coordinate is finite and it has enough points to enclose area. */
export function isValidGlyph(g: Glyph): boolean {
  const fin = (v?: Vec2) => !v || (Number.isFinite(v.x) && Number.isFinite(v.y));
  return g.contours.every(
    (c) => c.points.length >= (c.closed ? 3 : 2) && c.points.every((p) => fin(p) && fin(p.in) && fin(p.out)),
  );
}
