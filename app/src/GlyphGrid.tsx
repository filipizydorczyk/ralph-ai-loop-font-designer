import { type KeyboardEvent, type MouseEvent, useMemo, useRef, useState } from "react";
import type { Glyph, Metrics } from "../shared/model.js";

export function glyphLabel(g: Glyph): string {
  return g.unicode !== null ? String.fromCodePoint(g.unicode) : g.name;
}

export function glyphPath(g: Glyph): string {
  const parts: string[] = [];
  for (const c of g.contours) {
    const pts = c.points;
    if (pts.length === 0) continue;
    parts.push(`M${pts[0].x} ${pts[0].y}`);
    const count = c.closed ? pts.length : pts.length - 1;
    for (let i = 0; i < count; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      if (a.out || b.in) {
        const o = a.out ?? a;
        const n = b.in ?? b;
        parts.push(`C${o.x} ${o.y} ${n.x} ${n.y} ${b.x} ${b.y}`);
      } else {
        parts.push(`L${b.x} ${b.y}`);
      }
    }
    if (c.closed) parts.push("Z");
  }
  return parts.join("");
}

/** Matches a typed character, `U+XXXX`, or a glyph name fragment. */
export function glyphMatches(g: Glyph, query: string): boolean {
  const q = query.trim();
  if (!q) return true;
  const hex = /^u\+([0-9a-f]{1,6})$/i.exec(q);
  if (hex) return g.unicode === parseInt(hex[1], 16);
  if ([...q].length === 1) return g.unicode === q.codePointAt(0);
  return g.name.toLowerCase().includes(q.toLowerCase());
}

/** A glyph with no outline that is not expected to be blank (e.g. not a space). */
export function isMissing(g: Glyph): boolean {
  if (g.contours.length > 0) return false;
  if (g.unicode === null) return true;
  return !/\s/u.test(String.fromCodePoint(g.unicode)) && g.unicode !== 0xad;
}

export function GlyphGrid({
  glyphs,
  metrics,
  baseline,
  selection,
  active,
  previews,
  onSelect,
}: {
  glyphs: Glyph[];
  metrics: Metrics;
  baseline: Map<string, Glyph>;
  selection: Set<string>;
  active: string | null;
  /** Uncommitted batch results shown in place of the stored glyph. */
  previews?: Map<string, Glyph>;
  onSelect: (names: string[], active: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [focusName, setFocusName] = useState<string | null>(null);
  const anchor = useRef<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const visible = useMemo(() => glyphs.filter((g) => glyphMatches(g, query)), [glyphs, query]);
  const focusable = visible.find((g) => g.name === focusName)?.name ?? visible.find((g) => g.name === active)?.name ?? visible[0]?.name;

  function pick(name: string, e: { shiftKey: boolean; ctrlKey: boolean; metaKey: boolean }) {
    const names = visible.map((g) => g.name);
    if (e.shiftKey && anchor.current && names.includes(anchor.current)) {
      const a = names.indexOf(anchor.current);
      const b = names.indexOf(name);
      onSelect(names.slice(Math.min(a, b), Math.max(a, b) + 1), name);
    } else if (e.ctrlKey || e.metaKey) {
      const next = new Set(selection);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      anchor.current = name;
      onSelect([...next], name);
    } else {
      anchor.current = name;
      onSelect([name], name);
    }
    setFocusName(name);
  }

  function onKeyDown(e: KeyboardEvent<HTMLUListElement>) {
    const names = visible.map((g) => g.name);
    const idx = focusable ? names.indexOf(focusable) : -1;
    if (idx < 0) return;
    const items = listRef.current?.querySelectorAll<HTMLElement>("button") ?? [];
    let cols = 1;
    if (items.length > 1) {
      const top = items[0].offsetTop;
      cols = 0;
      for (const it of items) {
        if (it.offsetTop !== top) break;
        cols++;
      }
    }
    const step: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols, ArrowDown: cols };
    let target = idx;
    if (e.key in step) target = Math.min(names.length - 1, Math.max(0, idx + step[e.key]));
    else if (e.key === "Home") target = 0;
    else if (e.key === "End") target = names.length - 1;
    else if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      pick(names[idx], e);
      return;
    } else return;
    e.preventDefault();
    setFocusName(names[target]);
    if (e.shiftKey) pick(names[target], e);
    requestAnimationFrame(() => listRef.current?.querySelectorAll<HTMLElement>("button")[target]?.focus());
  }

  const em = metrics.ascender - metrics.descender;

  return (
    <>
      <label className="glyph-search">
        <span className="visually-hidden">Search glyphs</span>
        <input
          type="search"
          value={query}
          placeholder="Search: A, U+0041, name"
          onChange={(e) => setQuery(e.target.value)}
        />
      </label>
      <p className="glyph-count" role="status" aria-live="polite">
        {visible.length === glyphs.length
          ? `${glyphs.length} glyphs`
          : `${visible.length} of ${glyphs.length} glyphs`}
        {selection.size > 1 ? ` · ${selection.size} selected` : ""}
      </p>
      {visible.length === 0 ? (
        <p className="state">No glyphs match “{query}”.</p>
      ) : (
        <ul className="glyphs glyph-grid" ref={listRef} onKeyDown={onKeyDown} aria-multiselectable="true">
          {visible.map((g) => {
            const base = baseline.get(g.name);
            const edited = base !== g && JSON.stringify(base) !== JSON.stringify(g);
            const missing = isMissing(g);
            const selected = selection.has(g.name);
            const shownGlyph = previews?.get(g.name) ?? g;
            const previewed = shownGlyph !== g;
            const cls = ["glyph-cell", selected && "is-selected", edited && "is-edited", missing && "is-missing", previewed && "is-previewing"]
              .filter(Boolean)
              .join(" ");
            const state = [selected && "selected", edited && "edited", missing && "missing outline", previewed && "previewing"].filter(Boolean);
            return (
              <li key={g.name}>
                <button
                  type="button"
                  className={cls}
                  tabIndex={g.name === focusable ? 0 : -1}
                  aria-pressed={selected}
                  aria-label={`${glyphLabel(g)} ${g.name}${state.length ? `, ${state.join(", ")}` : ""}`}
                  title={`${g.name}${g.unicode !== null ? ` · U+${g.unicode.toString(16).toUpperCase().padStart(4, "0")}` : ""}`}
                  onClick={(e: MouseEvent) => pick(g.name, e)}
                  onFocus={() => setFocusName(g.name)}
                >
                  <svg viewBox={`0 ${-metrics.ascender} ${Math.max(shownGlyph.advanceWidth, 1)} ${em}`} aria-hidden="true" focusable="false">
                    <path d={glyphPath(shownGlyph)} transform="scale(1,-1)" fill="currentColor" />
                  </svg>
                  <span className="glyph-cell__label">{glyphLabel(g)}</span>
                  {edited && <span className="glyph-cell__dot" aria-hidden="true" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
