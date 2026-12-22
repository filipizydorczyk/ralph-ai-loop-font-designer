import { useEffect, useRef } from "react";
import { SHORTCUT_GROUPS } from "./shortcuts";

export function ShortcutsOverlay({ onClose }: { onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} className="dialog" aria-labelledby="shortcuts-title" onClose={onClose}>
      <h2 id="shortcuts-title" className="dialog__title">
        Keyboard shortcuts
      </h2>
      <div className="shortcuts" tabIndex={0} role="region" aria-label="Shortcut list">
        {SHORTCUT_GROUPS.map((g) => (
          <section key={g.title} aria-label={g.title}>
            <h3 className="export-issues__title">{g.title}</h3>
            <dl className="shortcuts__list">
              {g.items.map((i) => (
                <div key={i.keys} className="shortcuts__row">
                  <dt>
                    <kbd>{i.keys}</kbd>
                  </dt>
                  <dd>{i.action}</dd>
                </div>
              ))}
            </dl>
          </section>
        ))}
      </div>
      <div className="dialog__actions">
        <button type="button" className="btn btn--primary" onClick={() => ref.current?.close()}>
          Close
        </button>
      </div>
    </dialog>
  );
}
