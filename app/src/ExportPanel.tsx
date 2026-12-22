import { type ExportIssue, hasBlockers } from "../shared/export-validation.js";

export function ExportPanel({
  issues,
  variantName,
  onJump,
  onExport,
}: {
  issues: ExportIssue[];
  variantName: string;
  onJump: (glyph: string) => void;
  onExport?: () => void;
}) {
  const blockers = issues.filter((i) => i.severity === "blocker");
  const warnings = issues.filter((i) => i.severity === "warning");
  const blocked = hasBlockers(issues);

  const list = (items: ExportIssue[], title: string, kind: string) =>
    items.length > 0 && (
      <div className={`export-issues export-issues--${kind}`}>
        <h3 className="export-issues__title">
          {title} ({items.length})
        </h3>
        <ul aria-label={title}>
          {items.map((i, n) => (
            <li key={`${i.rule}-${i.glyph ?? ""}-${n}`}>
              <p>{i.message}</p>
              <p className="export-issues__hint">Fix: {i.hint}</p>
              {i.glyph && (
                <button type="button" className="link" onClick={() => onJump(i.glyph as string)}>
                  Go to glyph {i.glyph}
                </button>
              )}
            </li>
          ))}
        </ul>
      </div>
    );

  return (
    <section className="transform" aria-label="Export">
      <h2 className="transform__title">Export</h2>
      <p className="transform__scope">Checks for variant "{variantName}".</p>
      {issues.length === 0 && <p role="status">No problems found. Ready to export.</p>}
      {list(blockers, "Blockers", "blocker")}
      {list(warnings, "Warnings", "warning")}
      {blocked && (
        <p role="status" className="export-issues__hint">
          Export is disabled until all blockers are fixed.
        </p>
      )}
      <div className="transform__actions">
        <button type="button" className="btn btn--primary" disabled={blocked || !onExport} onClick={onExport}>
          Export font
        </button>
      </div>
    </section>
  );
}
