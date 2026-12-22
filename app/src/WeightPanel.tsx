import { DEFAULT_WEIGHT, type WeightParams, type WeightTool } from "./weight";

const TOOLS: { id: WeightTool; label: string }[] = [
  { id: "weight", label: "Weight (expand / contract)" },
  { id: "slant", label: "Slant" },
  { id: "mirror-h", label: "Mirror horizontally" },
  { id: "mirror-v", label: "Mirror vertically" },
];

export function WeightPanel({
  params,
  onParams,
  onApply,
  scopeLabel = "the whole glyph",
}: {
  params: WeightParams;
  onParams: (p: WeightParams) => void;
  onApply: () => void;
  scopeLabel?: string;
}) {
  const set = (patch: Partial<WeightParams>) => onParams({ ...params, ...patch, active: true });
  const num = (raw: string, fallback: number) => {
    const n = Number(raw);
    return raw.trim() === "" || !Number.isFinite(n) ? fallback : n;
  };
  return (
    <section className="transform" aria-label="Weight, slant and mirror">
      <h2 className="transform__title">Weight, slant, mirror</h2>
      <p className="transform__scope">Applies to {scopeLabel}</p>
      <div className="transform__fields">
        <label className="transform__field">
          <span>Tool</span>
          <select value={params.tool} onChange={(e) => set({ tool: e.target.value as WeightTool })} aria-label="Weight tool">
            {TOOLS.map((t) => (
              <option key={t.id} value={t.id}>
                {t.label}
              </option>
            ))}
          </select>
        </label>
        {params.tool === "weight" && (
          <label className="transform__field">
            <span>Distance</span>
            <input
              type="number"
              value={params.distance}
              onChange={(e) => set({ distance: num(e.target.value, params.distance) })}
              aria-label="Offset distance (units)"
            />
            <span className="transform__unit">units</span>
          </label>
        )}
        {params.tool === "slant" && (
          <label className="transform__field">
            <span>Angle</span>
            <input
              type="number"
              min={-45}
              max={45}
              value={params.angle}
              onChange={(e) => set({ angle: Math.max(-45, Math.min(45, num(e.target.value, params.angle))) })}
              aria-label="Slant angle (degrees)"
            />
            <span className="transform__unit">deg</span>
          </label>
        )}
      </div>
      {params.tool === "weight" && (
        <p className="transform__scope">Curves become straight segments after offsetting.</p>
      )}
      <div className="transform__actions">
        <button type="button" className="btn" onClick={() => set({})} disabled={params.active}>
          Preview
        </button>
        <button type="button" className="btn btn--primary" onClick={onApply} disabled={!params.active}>
          Apply
        </button>
        <button type="button" className="btn" onClick={() => onParams({ ...DEFAULT_WEIGHT, tool: params.tool })} disabled={!params.active}>
          Reset
        </button>
      </div>
    </section>
  );
}
