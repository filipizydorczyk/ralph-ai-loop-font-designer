import { useState } from "react";
import { type AlignEdge, type AlignScope, type DistributeAxis, itemCount } from "./align";
import type { Glyph } from "../shared/model.js";
import type { Sel } from "./pointEdit";

const EDGES: { id: AlignEdge; label: string }[] = [
  { id: "left", label: "Left" },
  { id: "center", label: "Center" },
  { id: "right", label: "Right" },
  { id: "top", label: "Top" },
  { id: "middle", label: "Middle" },
  { id: "baseline", label: "Baseline" },
];

export function AlignPanel({
  multiGlyph,
  glyph,
  sel,
  onAlign,
  onDistribute,
}: {
  multiGlyph: number;
  glyph: Glyph;
  sel: Sel[];
  onAlign: (edge: AlignEdge, scope: AlignScope) => void;
  onDistribute: (axis: DistributeAxis, scope: AlignScope) => void;
}) {
  const [scope, setScope] = useState<AlignScope>("contours");
  const count = itemCount(glyph, sel, scope);
  const canAlign = multiGlyph > 1 || count >= 2;
  const canDistribute = multiGlyph <= 1 && count >= 3;
  return (
    <section className="transform" aria-label="Align and distribute">
      <h2 className="transform__title">Align, distribute</h2>
      {multiGlyph > 1 ? (
        <p className="transform__scope">Aligns each outline within its advance box in {multiGlyph} glyphs</p>
      ) : (
        <>
          <label className="transform__field">
            <span>Items</span>
            <select value={scope} onChange={(e) => setScope(e.target.value as AlignScope)} aria-label="Align items">
              <option value="contours">Contours</option>
              <option value="points">Points</option>
            </select>
          </label>
          <p className="transform__scope">
            {count} {scope === "points" ? "point" : "contour"}
            {count === 1 ? "" : "s"} selected{scope === "contours" ? " (none selected = all)" : ""}
          </p>
        </>
      )}
      <div className="transform__actions" role="group" aria-label="Align">
        {EDGES.map((e) => (
          <button key={e.id} type="button" className="btn" disabled={!canAlign} onClick={() => onAlign(e.id, scope)}>
            {e.label}
          </button>
        ))}
      </div>
      <div className="transform__actions" role="group" aria-label="Distribute">
        <button type="button" className="btn" disabled={!canDistribute} onClick={() => onDistribute("horizontal", scope)}>
          Distribute horizontally
        </button>
        <button type="button" className="btn" disabled={!canDistribute} onClick={() => onDistribute("vertical", scope)}>
          Distribute vertically
        </button>
      </div>
      {!canDistribute && multiGlyph <= 1 && <p className="transform__scope">Distribute needs 3 or more items.</p>}
    </section>
  );
}
