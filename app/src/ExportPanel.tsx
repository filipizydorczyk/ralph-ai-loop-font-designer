import { useEffect, useState } from "react";
import { type ExportFormat, type ExportResult, exportProject } from "./api";
import { type ExportIssue, hasBlockers } from "../shared/export-validation.js";
import type { Variant } from "../shared/model.js";
import { fontFaceSnippet, previewFile, usageSnippet } from "./exportGuide";

function ExportGuide({
  result,
  variants,
  licenseName,
}: {
  result: ExportResult;
  variants: Variant[];
  licenseName: string;
}) {
  const css = fontFaceSnippet(variants, result.files);
  const firstVariant = Math.min(...result.files.map((f) => f.variant));
  const family = variants[firstVariant]?.familyName ?? "";
  const usage = usageSnippet(family);
  const [copied, setCopied] = useState<string | null>(null);
  const [text, setText] = useState("The quick brown fox jumps over the lazy dog 0123456789");
  const [previewFamily, setPreviewFamily] = useState<string | null>(null);
  const preview = previewFile(result.files, firstVariant);
  const previewUrl = preview?.url;

  useEffect(() => {
    if (!previewUrl) return;
    const name = `export-preview-${result.exportId}`;
    const face = new FontFace(name, `url(${previewUrl})`);
    let live = true;
    face
      .load()
      .then(() => {
        document.fonts.add(face);
        if (live) setPreviewFamily(name);
      })
      .catch(() => undefined);
    return () => {
      live = false;
      document.fonts.delete(face);
    };
  }, [previewUrl, result.exportId]);

  const copy = (key: string, value: string) => {
    navigator.clipboard
      .writeText(value)
      .then(() => setCopied(key))
      .catch(() => setCopied(null));
  };

  return (
    <section className="export-guide" aria-label="Export guide">
      <h3 className="export-issues__title">Use it on a website</h3>
      <ol>
        <li>Copy the exported files into a folder such as <code>fonts/</code> next to your CSS.</li>
        <li>Add the <code>@font-face</code> rule below to your stylesheet.</li>
        <li>Use the font family in your CSS.</li>
      </ol>
      <div className="export-guide__block">
        <pre aria-label="@font-face snippet"><code>{css}</code></pre>
        <button type="button" className="btn" onClick={() => copy("css", css)}>
          Copy @font-face
        </button>
      </div>
      <div className="export-guide__block">
        <pre aria-label="font-family usage"><code>{usage}</code></pre>
        <button type="button" className="btn" onClick={() => copy("usage", usage)}>
          Copy usage
        </button>
      </div>
      <p role="status" className="export-issues__hint">
        {copied ? "Copied to clipboard." : ""}
      </p>
      <label className="export-guide__preview-label">
        Preview with the exported font
        <textarea
          aria-label="Preview text"
          className="export-guide__preview"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          style={previewFamily ? { fontFamily: `"${previewFamily}", sans-serif` } : undefined}
        />
      </label>
      <p className="export-issues__hint">
        License reminder: {licenseName ? `this font is under ${licenseName}.` : "the license is unknown."} Check that
        it allows redistribution and keep the copyright notice and license text with the font files.
      </p>
    </section>
  );
}

const FORMATS: { id: ExportFormat; label: string; note: string }[] = [
  { id: "ttf", label: "TTF", note: "TrueType; curves converted to quadratic" },
  { id: "otf", label: "OTF", note: "OpenType (CFF)" },
  { id: "woff2", label: "WOFF2", note: "Compressed web font" },
];

const kb = (n: number) => `${Math.max(1, Math.round(n / 1024))} KB`;

export function ExportPanel({
  issues,
  variantName,
  onJump,
  projectId,
  variantIndex,
  variantCount,
  dirty,
  variants,
  licenseName,
}: {
  variants: Variant[];
  licenseName: string;
  issues: ExportIssue[];
  variantName: string;
  onJump: (glyph: string) => void;
  projectId: string;
  variantIndex: number;
  variantCount: number;
  /** Exports use the saved project, so unsaved edits block exporting. */
  dirty: boolean;
}) {
  const [formats, setFormats] = useState<ExportFormat[]>(["ttf"]);
  const [scope, setScope] = useState<"current" | "all">("current");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);

  const run = () => {
    setBusy(true);
    setError(null);
    setResult(null);
    exportProject(projectId, formats, scope === "all" ? undefined : [variantIndex])
      .then(setResult)
      .catch((e: Error) => setError(e.message))
      .finally(() => setBusy(false));
  };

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
      <fieldset className="export-formats">
        <legend>Formats</legend>
        {FORMATS.map((f) => (
          <label key={f.id}>
            <input
              type="checkbox"
              checked={formats.includes(f.id)}
              onChange={(e) =>
                setFormats((cur) => (e.target.checked ? [...cur, f.id] : cur.filter((x) => x !== f.id)))
              }
            />{" "}
            {f.label} <span className="export-issues__hint">{f.note}</span>
          </label>
        ))}
      </fieldset>
      {variantCount > 1 && (
        <fieldset className="export-formats">
          <legend>Variants</legend>
          <label>
            <input type="radio" name="export-scope" checked={scope === "current"} onChange={() => setScope("current")} />{" "}
            This variant
          </label>
          <label>
            <input type="radio" name="export-scope" checked={scope === "all"} onChange={() => setScope("all")} /> All{" "}
            {variantCount} variants
          </label>
        </fieldset>
      )}
      {dirty && (
        <p role="status" className="export-issues__hint">
          Save your changes first: export uses the saved project.
        </p>
      )}
      <div className="transform__actions">
        <button
          type="button"
          className="btn btn--primary"
          disabled={blocked || dirty || busy || formats.length === 0}
          onClick={run}
        >
          {busy ? "Exporting..." : "Export font"}
        </button>
      </div>
      {error && (
        <p role="alert" className="export-issues__hint">
          {error}
        </p>
      )}
      {result && (
        <div role="status">
          <h3 className="export-issues__title">Exported files</h3>
          <ul aria-label="Exported files">
            {result.files.map((f) => (
              <li key={f.url}>
                <a href={f.url} download={f.file}>
                  {f.file}
                </a>{" "}
                ({kb(f.size)})
              </li>
            ))}
          </ul>
        </div>
      )}
      {result && <ExportGuide result={result} variants={variants} licenseName={licenseName} />}
    </section>
  );
}
