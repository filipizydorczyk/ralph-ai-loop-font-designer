import { DEFAULT_SHAPE, type ShapeParams, type ShapeTool } from "./shape";

const TOOLS: { id: ShapeTool; label: string }[] = [
  { id: "round", label: "Round corners" },
  { id: "sharpen", label: "Sharpen corners" },
  { id: "smooth", label: "Smooth curve" },
  { id: "simplify", label: "Simplify" },
];

export function ShapePanel({
  params,
  onParams,
  onApply,
  scopeLabel,
}: {
  params: ShapeParams;
  onParams: (p: ShapeParams) => void;
  onApply: () => void;
  scopeLabel: string;
}) {
  const set = (patch: Partial<ShapeParams>) => onParams({ ...params, ...patch, active: true });
  const num = (raw: string, fallback: number) => {
    const n = Number(raw);
    return raw.trim() === "" || !Number.isFinite(n) ? fallback : n;
  };
  return (
    <section className="transform" aria-label="Outline shaping">
      <h2 className="transform__title">Outline shaping</h2>
      <p className="transform__scope">Applies to {scopeLabel}</p>
      <div className="transform__fields">
        <label className="transform__field">
          <span>Tool</span>
          <select value={params.tool} onChange={(e) => set({ tool: e.target.value as ShapeTool })} aria-label="Shaping tool">
            {TOOLS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        {(params.tool === "round" || params.tool === "sharpen") && (
          <label className="transform__field">
            <span>Radius</span>
            <input
              type="number"
              min={0}
              value={params.radius}
              onChange={(e) => set({ radius: Math.max(0, num(e.target.value, params.radius)) })}
              aria-label="Radius (units)"
            />
            <span className="transform__unit">units</span>
          </label>
        )}
        {params.tool === "smooth" && (
          <label className="transform__field">
            <span>Strength</span>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={params.strength}
              onChange={(e) => set({ strength: num(e.target.value, params.strength) })}
              aria-label="Smoothing strength"
            />
            <span className="transform__unit">{Math.round(params.strength * 100)}%</span>
          </label>
        )}
        {params.tool === "simplify" && (
          <label className="transform__field">
            <span>Tolerance</span>
            <input
              type="number"
              min={0}
              value={params.tolerance}
              onChange={(e) => set({ tolerance: Math.max(0, num(e.target.value, params.tolerance)) })}
              aria-label="Tolerance (units)"
            />
            <span className="transform__unit">units</span>
          </label>
        )}
      </div>
      <div className="transform__actions">
        <button type="button" className="btn" onClick={() => set({})} disabled={params.active}>
          Preview
        </button>
        <button type="button" className="btn btn--primary" onClick={onApply} disabled={!params.active}>
          Apply shaping
        </button>
        <button type="button" className="btn" onClick={() => onParams({ ...DEFAULT_SHAPE, tool: params.tool })} disabled={!params.active}>
          Reset shaping
        </button>
      </div>
    </section>
  );
}
