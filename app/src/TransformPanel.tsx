import { useState } from "react";
import { DEFAULT_TRANSFORM, isIdentity, type TransformParams } from "./transform";

const FIELDS: { key: keyof TransformParams; label: string; unit: string; step: number }[] = [
  { key: "dx", label: "Offset X", unit: "units", step: 1 },
  { key: "dy", label: "Offset Y", unit: "units", step: 1 },
  { key: "scaleX", label: "Scale X", unit: "%", step: 1 },
  { key: "scaleY", label: "Scale Y", unit: "%", step: 1 },
  { key: "rotate", label: "Rotate", unit: "deg", step: 1 },
  { key: "skew", label: "Skew", unit: "deg", step: 1 },
];

export function TransformPanel({
  params,
  onParams,
  onApply,
  scopeLabel,
}: {
  params: TransformParams;
  onParams: (p: TransformParams) => void;
  onApply: () => void;
  scopeLabel: string;
}) {
  const [uniform, setUniform] = useState(true);
  const idle = isIdentity(params);
  const set = (key: keyof TransformParams, raw: string) => {
    const n = Number(raw);
    const value = raw.trim() === "" || !Number.isFinite(n) ? DEFAULT_TRANSFORM[key] : n;
    onParams(uniform && (key === "scaleX" || key === "scaleY") ? { ...params, scaleX: value, scaleY: value } : { ...params, [key]: value });
  };
  return (
    <section className="transform" aria-label="Transform">
      <h2 className="transform__title">Transform</h2>
      <p className="transform__scope">Applies to {scopeLabel}</p>
      <div className="transform__fields">
        {FIELDS.map((f) => (
          <label key={f.key} className="transform__field">
            <span>{f.label}</span>
            <input
              type="number"
              step={f.step}
              value={params[f.key]}
              onChange={(e) => set(f.key, e.target.value)}
              aria-label={`${f.label} (${f.unit})`}
            />
            <span className="transform__unit">{f.unit}</span>
          </label>
        ))}
      </div>
      <label className="transform__uniform">
        <input
          type="checkbox"
          checked={uniform}
          onChange={(e) => {
            setUniform(e.target.checked);
            if (e.target.checked) onParams({ ...params, scaleY: params.scaleX });
          }}
        />
        Uniform scale
      </label>
      <div className="transform__actions">
        <button type="button" className="btn btn--primary" onClick={onApply} disabled={idle}>
          Apply
        </button>
        <button type="button" className="btn" onClick={() => onParams(DEFAULT_TRANSFORM)} disabled={idle}>
          Cancel
        </button>
        <button type="button" className="btn" onClick={() => onParams(DEFAULT_TRANSFORM)} disabled={idle}>
          Reset
        </button>
      </div>
    </section>
  );
}
