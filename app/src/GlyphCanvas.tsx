import { type KeyboardEvent, type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import type { Glyph, Metrics } from "../shared/model.js";
import { glyphPath } from "./GlyphGrid";
import {
  fitView,
  glyphBounds,
  gridStep,
  panBy,
  snap,
  toGlyph,
  toScreen,
  type View,
  zoomAt,
} from "./canvasView";

import {
  addPointOnSegment,
  deleteSelection,
  isSmooth,
  moveSelection,
  nearestSegment,
  type Sel,
  selectInRect,
  selKey,
  toggleSmooth,
} from "./pointEdit";

const PAN_STEP = 60;
const HIT_RADIUS = 8;
const NUDGE = 1;
const NUDGE_BIG = 10;

type Gesture =
  | { kind: "pan"; x: number; y: number }
  | { kind: "move"; anchor: { x: number; y: number }; base: Glyph; start: { x: number; y: number }; moved: boolean }
  | { kind: "marquee"; a: { x: number; y: number }; b: { x: number; y: number }; additive: boolean };

export function GlyphCanvas({
  glyph: committed,
  metrics,
  xHeight,
  onChange,
  onSelectionChange,
}: {
  glyph: Glyph;
  metrics: Metrics;
  xHeight: number;
  onChange?: (glyph: Glyph, label: string) => void;
  onSelectionChange?: (sel: Sel[]) => void;
}) {
  const [live, setLive] = useState<{ key: string; glyph: Glyph } | null>(null);
  const [selState, setSelState] = useState<{ key: string; sel: Sel[] }>({ key: "", sel: [] });
  const [marquee, setMarquee] = useState<{ a: { x: number; y: number }; b: { x: number; y: number } } | null>(null);
  const gesture = useRef<Gesture | null>(null);
  const glyph = live && live.key === committed.name ? live.glyph : committed;
  const sel = useMemo(
    () =>
      (selState.key === committed.name ? selState.sel : []).filter((s) => {
        const pt = glyph.contours[s.c]?.points[s.p];
        return !!pt && (!s.h || !!pt[s.h]);
      }),
    [selState, committed.name, glyph],
  );
  const selKeys = useMemo(() => new Set(sel.map(selKey)), [sel]);
  const selSig = [...selKeys].join("|");
  const reportSel = useRef(onSelectionChange);
  useEffect(() => {
    reportSel.current = onSelectionChange;
  });
  useEffect(() => {
    reportSel.current?.(sel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selSig]);
  const setSel = (next: Sel[]) => setSelState({ key: committed.name, sel: next });
  const hostRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [user, setUser] = useState<{ key: string; view: View } | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [snapOn, setSnapOn] = useState(true);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const spaceDown = useRef(false);
  const [panning, setPanning] = useState(false);

  const key = glyph.name;
  const fit = fitView(size.w || 1, size.h || 1, metrics, glyph.advanceWidth);
  const view = user && user.key === key ? user.view : fit;
  const viewRef = useRef(view);
  useEffect(() => {
    viewRef.current = view;
  });

  const update = (next: View) => setUser({ key, view: next });

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setSize({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * 0.002);
      setUser({ key, view: zoomAt(viewRef.current, factor, e.clientX - r.left, e.clientY - r.top) });
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [key]);

  const zoomCenter = (factor: number) => update(zoomAt(view, factor, size.w / 2, size.h / 2));
  const reset = () => setUser(null);

  const commit = (next: Glyph, label: string) => {
    setLive(null);
    onChange?.(next, label);
  };

  function hit(sx: number, sy: number): Sel | null {
    const near = (x: number, y: number) => {
      const s = toScreen(view, x, y);
      return Math.hypot(s.x - sx, s.y - sy) <= HIT_RADIUS;
    };
    // Handles first: they sit close to their point and are only shown to be grabbed.
    for (let ci = 0; ci < glyph.contours.length; ci++)
      for (let pi = 0; pi < glyph.contours[ci].points.length; pi++) {
        const p = glyph.contours[ci].points[pi];
        for (const h of ["in", "out"] as const) if (p[h] && near(p[h].x, p[h].y)) return { c: ci, p: pi, h };
      }
    for (let ci = 0; ci < glyph.contours.length; ci++)
      for (let pi = 0; pi < glyph.contours[ci].points.length; pi++) {
        const p = glyph.contours[ci].points[pi];
        if (near(p.x, p.y)) return { c: ci, p: pi };
      }
    return null;
  }

  function addPointAt(sx: number, sy: number) {
    const g = toGlyph(view, sx, sy);
    const seg = nearestSegment(glyph, g, HIT_RADIUS / view.scale);
    if (!seg) return;
    const r = addPointOnSegment(glyph, seg.c, seg.p, seg.t);
    if (!r) return;
    commit(r.glyph, "Add point");
    setSel([{ c: seg.c, p: r.index }]);
  }

  function addPointAfterSelection() {
    const s = sel[0];
    if (!s) return;
    const r = addPointOnSegment(glyph, s.c, s.p, 0.5);
    if (!r) return;
    commit(r.glyph, "Add point");
    setSel([{ c: s.c, p: r.index }]);
  }

  function removeSelection() {
    if (sel.length === 0) return;
    commit(deleteSelection(glyph, sel), "Delete point");
    setSel([]);
  }

  function smoothSelection() {
    const pts = sel.filter((s) => !s.h);
    if (pts.length === 0) return;
    commit(toggleSmooth(glyph, pts), "Toggle corner/smooth");
  }

  function nudge(dx: number, dy: number) {
    commit(moveSelection(glyph, sel, dx, dy), "Nudge points");
  }

  const onlyPoints = sel.filter((s) => !s.h);
  const allSmooth =
    onlyPoints.length > 0 && onlyPoints.every((s) => isSmooth(glyph.contours[s.c].points[s.p]));

  function onKeyDown(e: KeyboardEvent) {
    if (e.code === "Space") {
      spaceDown.current = true;
      e.preventDefault();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && !e.altKey && e.key.toLowerCase() === "a") {
      setSel(glyph.contours.flatMap((c, ci) => c.points.map((_, pi) => ({ c: ci, p: pi }))));
      e.preventDefault();
      return;
    }
    if (sel.length > 0) {
      const big = e.shiftKey ? NUDGE_BIG : NUDGE;
      if (e.key === "ArrowLeft") nudge(-big, 0);
      else if (e.key === "ArrowRight") nudge(big, 0);
      else if (e.key === "ArrowUp") nudge(0, big);
      else if (e.key === "ArrowDown") nudge(0, -big);
      else if (e.key === "Delete" || e.key === "Backspace") removeSelection();
      else if (e.key === "Escape") setSel([]);
      else if (e.key.toLowerCase() === "s" && !e.ctrlKey && !e.metaKey) smoothSelection();
      else if (e.key.toLowerCase() === "a" && e.altKey) addPointAfterSelection();
      else {
        zoomKeys(e);
        return;
      }
      e.preventDefault();
      return;
    }
    zoomKeys(e);
  }

  function zoomKeys(e: KeyboardEvent) {
    if (e.key === "+" || e.key === "=") zoomCenter(1.25);
    else if (e.key === "-" || e.key === "_") zoomCenter(0.8);
    else if (e.key === "0") reset();
    else if (e.key === "ArrowLeft") update(panBy(view, PAN_STEP, 0));
    else if (e.key === "ArrowRight") update(panBy(view, -PAN_STEP, 0));
    else if (e.key === "ArrowUp") update(panBy(view, 0, PAN_STEP));
    else if (e.key === "ArrowDown") update(panBy(view, 0, -PAN_STEP));
    else return;
    e.preventDefault();
  }

  function local(e: PointerEvent) {
    const r = e.currentTarget.getBoundingClientRect();
    return { sx: e.clientX - r.left, sy: e.clientY - r.top };
  }

  function onPointerDown(e: PointerEvent) {
    if (e.button === 1 || (e.button === 0 && spaceDown.current)) {
      gesture.current = { kind: "pan", x: e.clientX, y: e.clientY };
      setPanning(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
      return;
    }
    if (e.button !== 0 || !onChange) return;
    const { sx, sy } = local(e);
    const h = hit(sx, sy);
    const g = toGlyph(view, sx, sy);
    e.currentTarget.setPointerCapture(e.pointerId);
    if (h) {
      const k = selKey(h);
      let next = sel;
      if (e.shiftKey) next = selKeys.has(k) ? sel.filter((s) => selKey(s) !== k) : [...sel, h];
      else if (!selKeys.has(k)) next = [h];
      setSel(next);
      const pt = glyph.contours[h.c].points[h.p];
      const anchor = h.h ? (pt[h.h] as { x: number; y: number }) : pt;
      gesture.current = { kind: "move", anchor: { x: anchor.x, y: anchor.y }, base: glyph, start: g, moved: false };
      return;
    }
    gesture.current = { kind: "marquee", a: g, b: g, additive: e.shiftKey };
    if (!e.shiftKey) setSel([]);
  }

  function onPointerMove(e: PointerEvent) {
    const gs = gesture.current;
    const { sx, sy } = local(e);
    if (gs?.kind === "pan") {
      update(panBy(view, e.clientX - gs.x, e.clientY - gs.y));
      gesture.current = { kind: "pan", x: e.clientX, y: e.clientY };
      return;
    }
    const g = toGlyph(view, sx, sy);
    if (gs?.kind === "move") {
      let dx = g.x - gs.start.x;
      let dy = g.y - gs.start.y;
      if (!gs.moved && Math.hypot(dx, dy) * view.scale < 3) return;
      gs.moved = true;
      if (snapOn) {
        const st = gridStep(metrics);
        dx = snap(gs.anchor.x + dx, st) - gs.anchor.x;
        dy = snap(gs.anchor.y + dy, st) - gs.anchor.y;
      } else {
        dx = Math.round(dx);
        dy = Math.round(dy);
      }
      setLive({ key: committed.name, glyph: moveSelection(gs.base, sel, dx, dy) });
      return;
    }
    if (gs?.kind === "marquee") {
      gs.b = g;
      setMarquee({ a: gs.a, b: gs.b });
      return;
    }
    const step = gridStep(metrics);
    setCursor(snapOn ? { x: snap(g.x, step), y: snap(g.y, step) } : { x: Math.round(g.x), y: Math.round(g.y) });
  }

  function endDrag() {
    const gs = gesture.current;
    gesture.current = null;
    setPanning(false);
    setMarquee(null);
    if (gs?.kind === "move") {
      if (gs.moved && live) commit(live.glyph, sel.some((s) => s.h) ? "Move handle" : "Move points");
      else setLive(null);
    } else if (gs?.kind === "marquee") {
      const found = selectInRect(glyph, gs.a, gs.b);
      if (Math.hypot(gs.b.x - gs.a.x, gs.b.y - gs.a.y) * view.scale >= 3) {
        const keep = gs.additive ? sel : [];
        const keys = new Set(keep.map(selKey));
        setSel([...keep, ...found.filter((f) => !keys.has(selKey(f)))]);
      }
    }
  }

  const step = gridStep(metrics);
  const gridLines: { pos: number; vertical: boolean; major: boolean }[] = [];
  if (showGrid && size.w > 0 && view.scale * step >= 6) {
    const a = toGlyph(view, 0, size.h);
    const b = toGlyph(view, size.w, 0);
    for (let x = Math.ceil(a.x / step); x <= Math.floor(b.x / step); x++)
      gridLines.push({ pos: toScreen(view, x * step, 0).x, vertical: true, major: x % 5 === 0 });
    for (let y = Math.ceil(a.y / step); y <= Math.floor(b.y / step); y++)
      gridLines.push({ pos: toScreen(view, 0, y * step).y, vertical: false, major: y % 5 === 0 });
  }

  const guides = [
    { label: "ascender", y: metrics.ascender },
    { label: "x-height", y: xHeight },
    { label: "baseline", y: 0 },
    { label: "descender", y: metrics.descender },
  ];
  const origin = toScreen(view, 0, 0);
  const advanceX = toScreen(view, glyph.advanceWidth, 0).x;
  const bounds = glyphBounds(glyph);
  const top = toScreen(view, 0, metrics.ascender).y;
  const bottom = toScreen(view, 0, metrics.descender).y;
  const lsb = bounds ? Math.round(bounds.xMin) : null;
  const rsb = bounds ? Math.round(glyph.advanceWidth - bounds.xMax) : null;

  return (
    <div className="gcanvas">
      <div className="gcanvas__tools" role="toolbar" aria-label="Canvas view controls">
        <button type="button" className="btn" onClick={() => zoomCenter(0.8)} aria-label="Zoom out">
          −
        </button>
        <span className="gcanvas__zoom" aria-live="polite">
          {Math.round((view.scale * metrics.unitsPerEm) / 10)}%
        </span>
        <button type="button" className="btn" onClick={() => zoomCenter(1.25)} aria-label="Zoom in">
          +
        </button>
        <button type="button" className="btn" onClick={reset}>
          Fit
        </button>
        <label className="gcanvas__toggle">
          <input type="checkbox" checked={showGrid} onChange={(e) => setShowGrid(e.target.checked)} /> Grid
        </label>
        <label className="gcanvas__toggle">
          <input type="checkbox" checked={showGuides} onChange={(e) => setShowGuides(e.target.checked)} /> Guides
        </label>
        <label className="gcanvas__toggle">
          <input type="checkbox" checked={snapOn} onChange={(e) => setSnapOn(e.target.checked)} /> Snap
        </label>
        <span className="gcanvas__sep" aria-hidden="true" />
        <button type="button" className="btn" onClick={addPointAfterSelection} disabled={sel.length === 0 || !onChange} title="Add point after the selected point (Alt+A) or double-click an outline segment">
          Add point
        </button>
        <button type="button" className="btn" onClick={removeSelection} disabled={sel.length === 0 || !onChange} title="Delete selected (Delete)">
          Delete
        </button>
        <button type="button" className="btn" onClick={smoothSelection} disabled={onlyPoints.length === 0 || !onChange} title="Toggle corner / smooth (S)">
          {allSmooth ? "Make corner" : "Make smooth"}
        </button>
        <span className="gcanvas__readout">
          {sel.length > 0 ? `${sel.length} selected · ` : ""}
          {cursor ? `x ${cursor.x}  y ${cursor.y}` : ""}
        </span>
      </div>
      <div
        ref={hostRef}
        className={`gcanvas__host${panning ? " gcanvas__host--panning" : ""}`}
        tabIndex={0}
        role="application"
        aria-label={`Glyph canvas for ${glyph.name}. Click or drag points and handles, drag a box to select several, arrow keys nudge selected points (Shift for larger steps) or pan when nothing is selected, Delete removes, S toggles smooth, double-click an outline to add a point, plus and minus zoom, 0 fits, hold Space and drag to pan.`}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          if (e.code === "Space") spaceDown.current = false;
        }}
        onBlur={() => {
          spaceDown.current = false;
        }}
        onDoubleClick={(e) => {
          if (!onChange) return;
          const r = e.currentTarget.getBoundingClientRect();
          addPointAt(e.clientX - r.left, e.clientY - r.top);
        }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerLeave={() => setCursor(null)}
      >
        <svg className="gcanvas__svg" width={size.w} height={size.h} data-testid="glyph-svg">
          {gridLines.map((l, i) =>
            l.vertical ? (
              <line key={i} className={`gcanvas__grid${l.major ? " gcanvas__grid--major" : ""}`} x1={l.pos} x2={l.pos} y1={0} y2={size.h} />
            ) : (
              <line key={i} className={`gcanvas__grid${l.major ? " gcanvas__grid--major" : ""}`} y1={l.pos} y2={l.pos} x1={0} x2={size.w} />
            ),
          )}
          {showGuides &&
            guides.map((g) => {
              const y = toScreen(view, 0, g.y).y;
              return (
                <g key={g.label} className={`gcanvas__guide${g.label === "baseline" ? " gcanvas__guide--base" : ""}`}>
                  <line x1={0} x2={size.w} y1={y} y2={y} />
                  <text x={6} y={y - 4}>
                    {g.label} {g.y}
                  </text>
                </g>
              );
            })}
          {showGuides && (
            <g className="gcanvas__metric">
              <line x1={origin.x} x2={origin.x} y1={top} y2={bottom} />
              <line x1={advanceX} x2={advanceX} y1={top} y2={bottom} />
              <text x={advanceX + 4} y={top + 12}>
                advance {glyph.advanceWidth}
              </text>
              {bounds && (
                <>
                  <text x={origin.x + 4} y={bottom - 6}>
                    LSB {lsb}
                  </text>
                  <text x={advanceX - 4} y={bottom - 6} textAnchor="end">
                    RSB {rsb}
                  </text>
                </>
              )}
            </g>
          )}
          <g transform={`translate(${view.originX} ${view.originY}) scale(${view.scale} ${-view.scale})`}>
            <path d={glyphPath(glyph)} className="gcanvas__fill" fillRule="nonzero" />
          </g>
          <g className="gcanvas__nodes">
            {glyph.contours.map((c, ci) => (
              <g key={ci}>
                {c.points.map((p, pi) => {
                  const s = toScreen(view, p.x, p.y);
                  const ptSel = selKeys.has(selKey({ c: ci, p: pi }));
                  return (
                    <g key={pi}>
                      {(["in", "out"] as const).map((hn) => {
                        const h = p[hn];
                        if (!h) return null;
                        const hs = toScreen(view, h.x, h.y);
                        const hSel = selKeys.has(selKey({ c: ci, p: pi, h: hn }));
                        return (
                          <g key={hn}>
                            <line className="gcanvas__handle" x1={s.x} y1={s.y} x2={hs.x} y2={hs.y} />
                            <circle className={`gcanvas__handle-dot${hSel ? " is-selected" : ""}`} cx={hs.x} cy={hs.y} r={hSel ? 4 : 3} />
                          </g>
                        );
                      })}
                      {isSmooth(p) ? (
                        <circle className={`gcanvas__point${ptSel ? " is-selected" : ""}`} cx={s.x} cy={s.y} r={4} />
                      ) : (
                        <rect className={`gcanvas__point${ptSel ? " is-selected" : ""}`} x={s.x - 3.5} y={s.y - 3.5} width={7} height={7} />
                      )}
                    </g>
                  );
                })}
              </g>
            ))}
          </g>
          {marquee && (
            <rect
              className="gcanvas__marquee"
              x={Math.min(toScreen(view, marquee.a.x, marquee.a.y).x, toScreen(view, marquee.b.x, marquee.b.y).x)}
              y={Math.min(toScreen(view, marquee.a.x, marquee.a.y).y, toScreen(view, marquee.b.x, marquee.b.y).y)}
              width={Math.abs(marquee.b.x - marquee.a.x) * view.scale}
              height={Math.abs(marquee.b.y - marquee.a.y) * view.scale}
            />
          )}
        </svg>
      </div>
    </div>
  );
}
