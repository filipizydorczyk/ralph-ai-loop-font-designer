import { type ReactNode, useEffect, useRef, useState } from "react";
import type { Variant, VariantStyle } from "../shared/model.js";
import {
  createVariant,
  removeVariant,
  STYLE_OPTIONS,
  styleLabel,
  uniqueStyleName,
  updateVariant,
  variantLabel,
} from "../shared/variants.js";

type Mode = "new" | "rename" | "delete" | null;

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 className="dialog__title">{title}</h2>
      {children}
    </dialog>
  );
}

export function VariantsPanel({
  variants,
  index,
  onSelect,
  onChange,
}: {
  variants: Variant[];
  index: number;
  onSelect: (i: number) => void;
  onChange: (variants: Variant[], label: string, newIndex: number) => void;
}) {
  const [mode, setMode] = useState<Mode>(null);
  const [style, setStyle] = useState<VariantStyle>("bold");
  const [name, setName] = useState("");
  const [blank, setBlank] = useState(false);
  const active = variants[index] ?? variants[0];
  if (!active) return null;

  const open = (m: Exclude<Mode, null>) => {
    if (m === "new") {
      setStyle("bold");
      setName("Bold");
      setBlank(false);
    } else {
      setStyle(active.style);
      setName(active.styleName);
    }
    setMode(m);
  };
  const close = () => setMode(null);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (mode === "new") {
      const styleName = uniqueStyleName(variants, name || styleLabel(style));
      onChange([...variants, createVariant(active, { style, styleName, blank })], "Add variant", variants.length);
    } else if (mode === "rename") {
      const styleName = uniqueStyleName(variants, name || styleLabel(style), active);
      onChange(updateVariant(variants, index, { style, styleName }), "Edit variant style", index);
    }
    close();
  };
  const confirmDelete = () => {
    onChange(removeVariant(variants, index), "Delete variant", Math.max(0, index - 1));
    close();
  };

  return (
    <section className="transform" aria-label="Variants">
      <h2 className="transform__title">Variants</h2>
      <p className="transform__scope">
        A style-linked set of separate fonts (Regular, Bold, Italic…), not a variable font. Each variant is edited and
        exported on its own.
      </p>
      <ul className="variants" aria-label="Variant list">
        {variants.map((v, i) => (
          <li key={i}>
            <button
              type="button"
              className={`variants__item${i === index ? " is-active" : ""}`}
              aria-current={i === index ? "true" : undefined}
              onClick={() => onSelect(i)}
            >
              <span>{variantLabel(v)}</span>
              <span className="variants__meta">{styleLabel(v.style)}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="transform__actions">
        <button type="button" className="btn" onClick={() => open("new")}>
          New variant
        </button>
        <button type="button" className="btn" onClick={() => open("rename")}>
          Rename / style
        </button>
        <button type="button" className="btn" onClick={() => open("delete")} disabled={variants.length <= 1}>
          Delete
        </button>
      </div>
      {mode === "delete" && (
        <Modal title={`Delete variant "${variantLabel(active)}"?`} onClose={close}>
          <p>All of its glyph edits are removed. You can still undo until you save.</p>
          <div className="dialog__actions">
            <button type="button" className="btn" onClick={close}>
              Cancel
            </button>
            <button type="button" className="btn btn--danger" onClick={confirmDelete}>
              Delete variant
            </button>
          </div>
        </Modal>
      )}
      {(mode === "new" || mode === "rename") && (
        <Modal title={mode === "new" ? "New variant" : "Rename variant / change style"} onClose={close}>
          <form onSubmit={submit}>
            <label className="field">
              <span>Style name</span>
              <input value={name} onChange={(e) => setName(e.target.value)} required />
            </label>
            <label className="field">
              <span>Weight and italic flags in the exported font</span>
              <select
                value={style}
                onChange={(e) => {
                  const next = e.target.value as VariantStyle;
                  if (!name || name === styleLabel(style)) setName(styleLabel(next));
                  setStyle(next);
                }}
              >
                {STYLE_OPTIONS.map((o) => (
                  <option key={o.style} value={o.style}>
                    {o.label}
                  </option>
                ))}
              </select>
            </label>
            {mode === "new" && (
              <label className="transform__uniform">
                <input type="checkbox" checked={blank} onChange={(e) => setBlank(e.target.checked)} />
                Start with empty outlines (otherwise copies "{variantLabel(active)}")
              </label>
            )}
            <div className="dialog__actions">
              <button type="button" className="btn" onClick={close}>
                Cancel
              </button>
              <button type="submit" className="btn btn--primary">
                {mode === "new" ? "Create variant" : "Apply"}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </section>
  );
}
