import type { Glyph, Metrics, Point } from "../shared/model.js";
import type { Sel } from "./pointEdit";

export type AlignEdge = "left" | "center" | "right" | "top" | "middle" | "baseline";
export type AlignScope = "points" | "contours";
export type DistributeAxis = "horizontal" | "vertical";

interface Box {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** An item is a group of on-curve points that move together (with their handles). */
type Item = { c: number; p: number }[];

function itemsOf(g: Glyph, sel: Sel[], scope: AlignScope): Item[] {
  const pts = sel.filter((s) => !s.h);
  if (scope === "points") return pts.map((s) => [{ c: s.c, p: s.p }]);
  const cs = pts.length === 0 ? g.contours.map((_, i) => i) : [...new Set(pts.map((s) => s.c))].sort((a, b) => a - b);
  return cs.map((c) => g.contours[c].points.map((_, p) => ({ c, p })));
}

function boxOf(g: Glyph, item: Item): Box {
  const ps = item.map((i) => g.contours[i.c].points[i.p]);
  const xs = ps.map((p) => p.x);
  const ys = ps.map((p) => p.y);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

function union(boxes: Box[]): Box {
  return {
    x0: Math.min(...boxes.map((b) => b.x0)),
    y0: Math.min(...boxes.map((b) => b.y0)),
    x1: Math.max(...boxes.map((b) => b.x1)),
    y1: Math.max(...boxes.map((b) => b.y1)),
  };
}

function shift(g: Glyph, moves: { item: Item; dx: number; dy: number }[]): Glyph {
  const delta = new Map<string, { dx: number; dy: number }>();
  for (const m of moves) for (const i of m.item) delta.set(`${i.c}:${i.p}`, m);
  if (moves.every((m) => m.dx === 0 && m.dy === 0)) return g;
  return {
    ...g,
    contours: g.contours.map((c, ci) => ({
      ...c,
      points: c.points.map((p, pi): Point => {
        const d = delta.get(`${ci}:${pi}`);
        if (!d) return p;
        const mv = (v: { x: number; y: number }) => ({ x: v.x + d.dx, y: v.y + d.dy });
        const next: Point = { ...p, ...mv(p) };
        if (p.in) next.in = mv(p.in);
        if (p.out) next.out = mv(p.out);
        return next;
      }),
    })),
  };
}

function offsetFor(b: Box, target: Box, edge: AlignEdge): { dx: number; dy: number } {
  switch (edge) {
    case "left":
      return { dx: target.x0 - b.x0, dy: 0 };
    case "right":
      return { dx: target.x1 - b.x1, dy: 0 };
    case "center":
      return { dx: (target.x0 + target.x1) / 2 - (b.x0 + b.x1) / 2, dy: 0 };
    case "top":
      return { dx: 0, dy: target.y1 - b.y1 };
    case "baseline":
      return { dx: 0, dy: target.y0 - b.y0 };
    case "middle":
      return { dx: 0, dy: (target.y0 + target.y1) / 2 - (b.y0 + b.y1) / 2 };
  }
}

/** Number of items a selection resolves to; align needs 2+ unless aligning to the glyph. */
export function itemCount(g: Glyph, sel: Sel[], scope: AlignScope): number {
  return itemsOf(g, sel, scope).length;
}

/** Aligns the selected points (or contours holding a selected point; all contours if none) to the bounds of that selection. */
export function alignItems(g: Glyph, sel: Sel[], scope: AlignScope, edge: AlignEdge): Glyph {
  const items = itemsOf(g, sel, scope);
  if (items.length < 2) return g;
  const boxes = items.map((i) => boxOf(g, i));
  const target = union(boxes);
  return shift(
    g,
    items.map((item, k) => ({ item, ...offsetFor(boxes[k], target, edge) })),
  );
}

/** Spaces 3+ items so the gaps between neighbouring bounding boxes are equal; the outermost items stay put. */
export function distributeItems(g: Glyph, sel: Sel[], scope: AlignScope, axis: DistributeAxis): Glyph {
  const items = itemsOf(g, sel, scope);
  if (items.length < 3) return g;
  const h = axis === "horizontal";
  const lo = (b: Box) => (h ? b.x0 : b.y0);
  const hi = (b: Box) => (h ? b.x1 : b.y1);
  const entries = items
    .map((item) => ({ item, box: boxOf(g, item) }))
    .sort((a, b) => lo(a.box) + hi(a.box) - (lo(b.box) + hi(b.box)));
  const first = entries[0].box;
  const last = entries[entries.length - 1].box;
  const total = hi(last) - lo(first);
  const sizes = entries.reduce((s, e) => s + (hi(e.box) - lo(e.box)), 0);
  const gap = (total - sizes) / (entries.length - 1);
  let cursor = lo(first);
  const moves = entries.map((e) => {
    const d = cursor - lo(e.box);
    cursor += hi(e.box) - lo(e.box) + gap;
    return { item: e.item, dx: h ? d : 0, dy: h ? 0 : d };
  });
  return shift(g, moves);
}

/** Aligns the whole outline inside the glyph's advance box (horizontal) or ascender/descender box (vertical); baseline sits the outline's bottom on y=0. */
export function alignOutline(g: Glyph, metrics: Pick<Metrics, "ascender" | "descender">, edge: AlignEdge): Glyph {
  const all: Item = g.contours.flatMap((c, ci) => c.points.map((_, p) => ({ c: ci, p })));
  if (all.length === 0) return g;
  const target: Box = { x0: 0, y0: 0, x1: g.advanceWidth, y1: metrics.ascender };
  if (edge === "middle") {
    target.y0 = metrics.descender;
  }
  return shift(g, [{ item: all, ...offsetFor(boxOf(g, all), target, edge) }]);
}
