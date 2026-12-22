import { type KeyboardEvent, type PointerEvent, useEffect, useRef, useState } from "react";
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

const PAN_STEP = 60;

export function GlyphCanvas({
  glyph,
  metrics,
  xHeight,
}: {
  glyph: Glyph;
  metrics: Metrics;
  xHeight: number;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [user, setUser] = useState<{ key: string; view: View } | null>(null);
  const [showGrid, setShowGrid] = useState(true);
  const [showGuides, setShowGuides] = useState(true);
  const [snapOn, setSnapOn] = useState(true);
  const [cursor, setCursor] = useState<{ x: number; y: number } | null>(null);
  const spaceDown = useRef(false);
  const drag = useRef<{ x: number; y: number } | null>(null);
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

  function onKeyDown(e: KeyboardEvent) {
    if (e.code === "Space") {
      spaceDown.current = true;
      e.preventDefault();
      return;
    }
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

  function onPointerDown(e: PointerEvent) {
    if (e.button === 1 || (e.button === 0 && spaceDown.current)) {
      drag.current = { x: e.clientX, y: e.clientY };
      setPanning(true);
      e.currentTarget.setPointerCapture(e.pointerId);
      e.preventDefault();
    }
  }

  function onPointerMove(e: PointerEvent) {
    if (drag.current) {
      update(panBy(view, e.clientX - drag.current.x, e.clientY - drag.current.y));
      drag.current = { x: e.clientX, y: e.clientY };
      return;
    }
    const r = e.currentTarget.getBoundingClientRect();
    const g = toGlyph(view, e.clientX - r.left, e.clientY - r.top);
    const step = gridStep(metrics);
    setCursor(snapOn ? { x: snap(g.x, step), y: snap(g.y, step) } : { x: Math.round(g.x), y: Math.round(g.y) });
  }

  function endDrag() {
    drag.current = null;
    setPanning(false);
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
        <span className="gcanvas__readout">
          {cursor ? `x ${cursor.x}  y ${cursor.y}` : ""}
        </span>
      </div>
      <div
        ref={hostRef}
        className={`gcanvas__host${panning ? " gcanvas__host--panning" : ""}`}
        tabIndex={0}
        role="application"
        aria-label={`Glyph canvas for ${glyph.name}. Plus and minus zoom, 0 fits, arrow keys pan, hold Space and drag to pan.`}
        onKeyDown={onKeyDown}
        onKeyUp={(e) => {
          if (e.code === "Space") spaceDown.current = false;
        }}
        onBlur={() => {
          spaceDown.current = false;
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
                  return (
                    <g key={pi}>
                      {[p.in, p.out].map((h, hi) => {
                        if (!h) return null;
                        const hs = toScreen(view, h.x, h.y);
                        return (
                          <g key={hi}>
                            <line className="gcanvas__handle" x1={s.x} y1={s.y} x2={hs.x} y2={hs.y} />
                            <circle className="gcanvas__handle-dot" cx={hs.x} cy={hs.y} r={3} />
                          </g>
                        );
                      })}
                      <rect className="gcanvas__point" x={s.x - 3.5} y={s.y - 3.5} width={7} height={7} />
                    </g>
                  );
                })}
              </g>
            ))}
          </g>
        </svg>
      </div>
    </div>
  );
}
