import { useState } from "react";
import type { Glyph } from "../shared/model.js";
import { autoSpace, bearingsOf, setAdvance, setLsb, setRsb } from "./spacing";

/** `working` is the previewed glyph (or null when untouched); edits accumulate on it until applied or reset. */
export function SpacingPanel({
  glyph,
  working,
  onWorking,
  onApply,
  scopeLabel = "the current glyph",
  batch = false,
  onAutoSpace,
}: {
  glyph: Glyph;
  working: Glyph | null;
  onWorking: (g: Glyph | null) => void;
  onApply: () => void;
  scopeLabel?: string;
  batch?: boolean;
  onAutoSpace?: (value: number) => void;
}) {
  const [auto, setAuto] = useState(40);
  const shown = working ?? glyph;
  const b = bearingsOf(shown);
  const num = (raw: string, fallback: number) => {
    const n = Number(raw);
    return raw.trim() === "" || !Number.isFinite(n) ? fallback : n;
  };
  return (
    <section className="transform" aria-label="Spacing">
      <h2 className="transform__title">Spacing</h2>
      <p className="transform__scope">Applies to {scopeLabel}</p>
      {batch && (
        <p className="transform__scope">
          Field edits shift every selected glyph by the same amount; auto-space sets each glyph's own bearings.
        </p>
      )}
      <div className="transform__fields">
        <label className="transform__field">
          <span>Advance</span>
          <input
            type="number"
            value={shown.advanceWidth}
            min={0}
            onChange={(e) => onWorking(setAdvance(shown, num(e.target.value, shown.advanceWidth)))}
            aria-label="Advance width (units)"
          />
          <span className="transform__unit">units</span>
        </label>
        <label className="transform__field">
          <span>LSB</span>
          <input
            type="number"
            value={b?.lsb ?? 0}
            disabled={!b}
            onChange={(e) => onWorking(setLsb(shown, num(e.target.value, b?.lsb ?? 0)))}
            aria-label="Left side bearing (units)"
          />
          <span className="transform__unit">units</span>
        </label>
        <label className="transform__field">
          <span>RSB</span>
          <input
            type="number"
            value={b?.rsb ?? 0}
            disabled={!b}
            onChange={(e) => onWorking(setRsb(shown, num(e.target.value, b?.rsb ?? 0)))}
            aria-label="Right side bearing (units)"
          />
          <span className="transform__unit">units</span>
        </label>
        <label className="transform__field">
          <span>Auto-space</span>
          <input type="number" value={auto} onChange={(e) => setAuto(num(e.target.value, auto))} aria-label="Auto-space bearing (units)" />
          <span className="transform__unit">units</span>
        </label>
      </div>
      <div className="transform__actions">
        <button type="button" className="btn" disabled={!b} onClick={() => {
            onWorking(autoSpace(shown, auto));
            onAutoSpace?.(auto);
          }}>
          Preview auto-space
        </button>
        <button type="button" className="btn btn--primary" onClick={onApply} disabled={!working}>
          Apply spacing
        </button>
        <button type="button" className="btn" onClick={() => onWorking(null)} disabled={!working}>
          Reset spacing
        </button>
      </div>
    </section>
  );
}
