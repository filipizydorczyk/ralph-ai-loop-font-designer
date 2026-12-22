import { type ComponentType, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { GlyphCanvas } from "./GlyphCanvas";
import { GlyphGrid, glyphLabel } from "./GlyphGrid";
import { TransformPanel } from "./TransformPanel";
import { SpacingPanel } from "./SpacingPanel";
import { ShapePanel } from "./ShapePanel";
import { WeightPanel } from "./WeightPanel";
import { AlignPanel } from "./AlignPanel";
import { VariantsPanel } from "./VariantsPanel";
import { ExportPanel } from "./ExportPanel";
import { ShortcutsOverlay } from "./ShortcutsOverlay";
import { TOOL_PANELS } from "./shortcuts";
import { validateVariant } from "../shared/export-validation.js";
import { type AlignEdge, type AlignScope, alignItems, alignOutline, type DistributeAxis, distributeItems } from "./align";
import { applyWeight, DEFAULT_WEIGHT, type WeightParams } from "./weight";
import { applyShape, DEFAULT_SHAPE, type ShapeParams } from "./shape";
import { DEFAULT_TRANSFORM, isIdentity, transformGlyph, type TransformParams } from "./transform";
import type { Sel } from "./pointEdit";
import type { Glyph } from "../shared/model.js";
import { autoSpace, relativeSpacing } from "./spacing";
import { xHeightOf } from "./canvasView";
import { type ProjectDetail, saveProject } from "./api";
import { clearDraft, type Draft, loadDraft, saveDraft } from "./drafts";
import { setNavGuard, UNSAVED_PROMPT } from "./navGuard";
import { canRedo, canUndo, emptyHistory, type History, push, redo, snapshotCommand, undo } from "./history";

type SaveState = "saved" | "unsaved" | "saving" | "failed";

const STATUS_TEXT: Record<SaveState, string> = {
  saved: "Saved",
  unsaved: "Unsaved changes",
  saving: "Saving…",
  failed: "Save failed - retry",
};

export function Editor({
  initial,
  Inspector,
}: {
  initial: ProjectDetail;
  Inspector: ComponentType<{ project: ProjectDetail; onChange: (p: ProjectDetail) => void }>;
}) {
  const [doc, setDoc] = useState<{ project: ProjectDetail; history: History<ProjectDetail> }>({
    project: initial,
    history: emptyHistory(),
  });
  const { project, history } = doc;
  const setProject = useCallback(
    (p: ProjectDetail | ((prev: ProjectDetail) => ProjectDetail)) =>
      setDoc((d) => ({ ...d, project: typeof p === "function" ? p(d.project) : p })),
    [],
  );
  const [base, setBase] = useState(initial);
  const [state, setState] = useState<SaveState>("saved");
  const [saveError, setSaveError] = useState<string | null>(null);
  const [variantIndex, setVariantIndex] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [selectedNames, setSelectedNames] = useState<string[]>([]);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  // Below 900px the glyph grid and inspector are drawers; this says which one is open.
  const [drawer, setDrawer] = useState<null | "glyphs" | "inspector">(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const editCount = useRef(0);
  const dirty = state !== "saved";

  useEffect(() => {
    let live = true;
    void loadDraft(initial.id).then((d) => {
      if (live && d) setDraft(d);
    });
    return () => {
      live = false;
    };
  }, [initial.id]);

  const edit = useCallback((next: ProjectDetail, label = "Edit") => {
    editCount.current++;
    setDoc((d) => ({
      project: next,
      history: push(d.history, snapshotCommand(label, d.project, next)),
    }));
    setState("unsaved");
  }, []);

  // Undo/redo restore content only; the revision always stays the latest server one.
  const travel = useCallback((step: typeof undo) => {
    editCount.current++;
    setDoc((d) => {
      const r = step(d.history, d.project);
      return { history: r.history, project: { ...r.state, revision: d.project.revision } };
    });
    setState("unsaved");
  }, []);
  const doUndo = useCallback(() => travel(undo), [travel]);
  const doRedo = useCallback(() => travel(redo), [travel]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName))) return;
      const k = e.key.toLowerCase();
      if (k === "z" && !e.shiftKey) doUndo();
      else if ((k === "z" && e.shiftKey) || k === "y") doRedo();
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [doUndo, doRedo]);

  useEffect(() => {
    if (!dirty) return;
    const timer = setTimeout(() => {
      void saveDraft({ projectId: project.id, baseRevision: project.revision, savedAt: Date.now(), project });
    }, 300);
    return () => clearTimeout(timer);
  }, [dirty, project]);

  useEffect(() => {
    if (!dirty) {
      setNavGuard(null);
      return;
    }
    setNavGuard(() => window.confirm(UNSAVED_PROMPT));
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      setNavGuard(null);
    };
  }, [dirty]);

  function save() {
    const snapshot = project;
    const startCount = editCount.current;
    setState("saving");
    setSaveError(null);
    saveProject(snapshot).then(
      (saved) => {
        if (editCount.current === startCount) {
          setProject(saved);
          setBase(saved);
          setState("saved");
          void clearDraft(saved.id);
        } else {
          // Edited while saving: keep the edits, adopt the new revision.
          setProject((p) => ({ ...p, revision: saved.revision }));
          setState("unsaved");
        }
      },
      (err: Error) => {
        setState("failed");
        setSaveError(err.message);
        void saveDraft({ projectId: snapshot.id, baseRevision: snapshot.revision, savedAt: Date.now(), project: snapshot });
      },
    );
  }

  const variants = project.variants;
  const variant = variants[variantIndex] ?? variants[0];
  const glyphs = useMemo(() => variant?.glyphs ?? [], [variant]);
  const current = glyphs.find((g) => g.name === selected) ?? glyphs[0];
  const baseline = useMemo(
    () => new Map((base.variants[variantIndex]?.glyphs ?? []).map((g) => [g.name, g])),
    [base, variantIndex],
  );
  const selection = useMemo(() => {
    const s = new Set(selectedNames.filter((n) => glyphs.some((g) => g.name === n)));
    if (s.size === 0 && current) s.add(current.name);
    return s;
  }, [selectedNames, glyphs, current]);
  const setSelection = (s: Set<string>) => setSelectedNames([...s]);
  const label = glyphLabel;
  const [params, setParams] = useState<TransformParams>(DEFAULT_TRANSFORM);
  const [canvasSel, setCanvasSel] = useState<Sel[]>([]);
  const batch = selection.size > 1;
  // Point selections only make sense on one glyph; batch edits act on whole outlines.
  const effSel = useMemo<Sel[]>(() => (batch ? [] : canvasSel), [batch, canvasSel]);
  const preview = useMemo(
    () => (current && !isIdentity(params) ? transformGlyph(current, effSel, params) : null),
    [current, effSel, params],
  );
  const [shapeParams, setShapeParams] = useState<ShapeParams>(DEFAULT_SHAPE);
  const shapePreview = useMemo(
    () => (current && shapeParams.active ? applyShape(current, effSel, shapeParams) : null),
    [current, effSel, shapeParams],
  );
  const [weightParams, setWeightParams] = useState<WeightParams>(DEFAULT_WEIGHT);
  const weightPreview = useMemo(
    () => (current && weightParams.active ? applyWeight(current, weightParams) : null),
    [current, weightParams],
  );
  const applyWeightTool = () => {
    if (batch) return commitBatch((g) => applyWeight(g, weightParams), "Weight / slant / mirror");
    if (!weightPreview) return;
    commitGlyph(weightPreview, "Weight / slant / mirror");
  };
  const applyShaping = () => {
    if (batch) return commitBatch((g) => applyShape(g, [], shapeParams), "Outline shaping");
    if (!shapePreview) return;
    commitGlyph(shapePreview, "Outline shaping");
  };
  const [spacingDraft, setSpacingDraft] = useState<Glyph | null>(null);
  const [spacingAuto, setSpacingAuto] = useState<number | null>(null);
  const spacingWorking = spacingDraft && current && spacingDraft.name === current.name ? spacingDraft : null;
  const spacingFn = useMemo<((g: Glyph) => Glyph) | null>(() => {
    if (!batch || !spacingWorking || !current) return null;
    return spacingAuto !== null ? (g) => autoSpace(g, spacingAuto) : relativeSpacing(current, spacingWorking);
  }, [batch, spacingWorking, spacingAuto, current]);
  const applySpacing = () => {
    if (!spacingWorking) return;
    if (spacingFn) commitBatch(spacingFn, "Spacing");
    else commitGlyph(spacingWorking, "Spacing");
    setSpacingDraft(null);
    setSpacingAuto(null);
  };
  // Uncommitted effect of the active tool on every selected glyph, shown in the grid.
  const batchPreviews = useMemo(() => {
    if (!batch) return undefined;
    const fn = !isIdentity(params)
      ? (g: Glyph) => transformGlyph(g, [], params)
      : shapeParams.active
        ? (g: Glyph) => applyShape(g, [], shapeParams)
        : weightParams.active
          ? (g: Glyph) => applyWeight(g, weightParams)
          : spacingFn;
    if (!fn) return undefined;
    return new Map(glyphs.filter((g) => selection.has(g.name)).map((g) => [g.name, fn(g)] as const));
  }, [batch, params, shapeParams, weightParams, spacingFn, glyphs, selection]);
  const scopeLabel = batch
    ? `${selection.size} glyphs`
    : canvasSel.length > 0
      ? `${canvasSel.length} selected point${canvasSel.length === 1 ? "" : "s"}`
      : "the whole glyph";
  const applyTransform = () => {
    if (batch) return commitBatch((g) => transformGlyph(g, [], params), "Transform");
    if (!preview) return;
    commitGlyph(preview, "Transform");
  };
  function commitGlyph(g: Glyph, lbl: string) {
    setParams(DEFAULT_TRANSFORM);
    setShapeParams((s) => ({ ...DEFAULT_SHAPE, tool: s.tool }));
    setWeightParams((w) => ({ ...DEFAULT_WEIGHT, tool: w.tool }));
    edit(
      {
        ...project,
        variants: project.variants.map((v, vi) =>
          vi === variantIndex ? { ...v, glyphs: v.glyphs.map((x) => (x.name === g.name ? g : x)) } : v,
        ),
      },
      lbl,
    );
  }
  function commitBatch(fn: (g: Glyph) => Glyph, lbl: string) {
    alignGlyphs(fn, lbl, selection);
    setSpacingDraft(null);
    setSpacingAuto(null);
  }
  const alignGlyphs = (fn: (g: Glyph) => Glyph, lbl: string, names: Set<string>) => {
    setParams(DEFAULT_TRANSFORM);
    setShapeParams((s) => ({ ...DEFAULT_SHAPE, tool: s.tool }));
    setWeightParams((w) => ({ ...DEFAULT_WEIGHT, tool: w.tool }));
    edit(
      {
        ...project,
        variants: project.variants.map((v, vi) =>
          vi === variantIndex ? { ...v, glyphs: v.glyphs.map((x) => (names.has(x.name) ? fn(x) : x)) } : v,
        ),
      },
      lbl,
    );
  };
  const onAlign = (edge: AlignEdge, scope: AlignScope) => {
    if (!current || !variant) return;
    if (selection.size > 1) alignGlyphs((g) => alignOutline(g, variant.metrics, edge), "Align outlines", selection);
    else alignGlyphs((g) => alignItems(g, canvasSel, scope, edge), "Align", new Set([current.name]));
  };
  const onDistribute = (axis: DistributeAxis, scope: AlignScope) => {
    if (!current) return;
    alignGlyphs((g) => distributeItems(g, canvasSel, scope, axis), "Distribute", new Set([current.name]));
  };
  const switchVariant = (i: number) => {
    setVariantIndex(i);
    setSelected(null);
    setSelectedNames([]);
    setCanvasSel([]);
    setSpacingDraft(null);
    setSpacingAuto(null);
    setParams(DEFAULT_TRANSFORM);
    setShapeParams((s) => ({ ...DEFAULT_SHAPE, tool: s.tool }));
    setWeightParams((w) => ({ ...DEFAULT_WEIGHT, tool: w.tool }));
  };
  const exportIssues = useMemo(() => (variant ? validateVariant(variant, project) : []), [variant, project]);
  const jumpToGlyph = (name: string) => {
    setSelected(name);
    setSelectedNames([name]);
    setCanvasSel([]);
    setSpacingDraft(null);
    setSpacingAuto(null);
    setParams(DEFAULT_TRANSFORM);
  };
  const xHeight = useMemo(() => (variant ? xHeightOf(glyphs, variant.metrics) : 0), [glyphs, variant]);

  const [showShortcuts, setShowShortcuts] = useState(false);
  const shortcutRef = useRef({ save, glyphs, inspectorOpen, state });
  useEffect(() => {
    shortcutRef.current = { save, glyphs, inspectorOpen, state };
  });
  useEffect(() => {
    const focusPanel = (label: string) => {
      const go = () => {
        const sec = document.querySelector<HTMLElement>(`.editor__inspector section[aria-label="${label}"]`);
        sec?.scrollIntoView({ block: "nearest" });
        sec?.querySelector<HTMLElement>("input:not([disabled]),select:not([disabled]),button:not([disabled])")?.focus();
      };
      setDrawer("inspector");
      if (shortcutRef.current.inspectorOpen) setTimeout(go, 0);
      else {
        setInspectorOpen(true);
        setTimeout(go, 0);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName));
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && !e.altKey && k === "s") {
        if (!/^(saving|saved)$/.test(shortcutRef.current.state)) shortcutRef.current.save();
      } else if (mod && !e.altKey && k === "e") focusPanel("Export");
      else if (mod && !e.altKey && k === "a" && !typing) {
        const gs = shortcutRef.current.glyphs;
        setSelectedNames(gs.map((g) => g.name));
      } else if (e.altKey && !mod && /^[1-7]$/.test(e.code.replace("Digit", ""))) {
        const p = TOOL_PANELS.find((x) => x.key === e.code.replace("Digit", ""));
        if (p) focusPanel(p.label);
      } else if (e.key === "?" && !mod && !typing) setShowShortcuts(true);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  return (
    <div className="editor">
      <header className="editor__bar">
        <a className="shell__brand" href="#/">
          Font Designer
        </a>
        <h1 className="editor__name">{project.name}</h1>
        <label className="editor__variant">
          <span>Variant</span>
          <select value={variantIndex} onChange={(e) => switchVariant(Number(e.target.value))}>
            {variants.map((v, i) => (
              <option key={v.style + i} value={i}>
                {v.styleName || v.style}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          className="btn editor__drawer-btn"
          aria-expanded={drawer === "glyphs"}
          onClick={() => setDrawer((d) => (d === "glyphs" ? null : "glyphs"))}
        >
          Glyphs
        </button>
        <button
          type="button"
          className="btn editor__drawer-btn"
          aria-expanded={drawer === "inspector"}
          onClick={() => setDrawer((d) => (d === "inspector" ? null : "inspector"))}
        >
          Tools
        </button>
        <button type="button" className="btn" onClick={doUndo} disabled={!canUndo(history)} title="Undo (Ctrl+Z)">
          Undo
        </button>
        <button type="button" className="btn" onClick={doRedo} disabled={!canRedo(history)} title="Redo (Ctrl+Shift+Z)">
          Redo
        </button>
        <button type="button" className="btn" onClick={() => setShowShortcuts(true)} title="Keyboard shortcuts (?)">
          Shortcuts
        </button>
        <span className={`save-state save-state--${state}`} role="status" aria-live="polite">
          {STATUS_TEXT[state]}
        </span>
        <button type="button" className="btn btn--primary" title="Save (Ctrl+S)" onClick={save} disabled={state === "saving" || state === "saved"}>
          {state === "failed" ? "Retry save" : "Save"}
        </button>
      </header>
      {saveError && state === "failed" && (
        <p className="editor__banner editor__banner--error" role="alert">
          Could not save: {saveError} Your changes are kept in this tab.
        </p>
      )}
      {draft && (
        <div className="editor__banner" role="region" aria-label="Draft recovery">
          <span>
            An unsaved local draft from {new Date(draft.savedAt).toLocaleString()} was found for this project.
          </span>
          <button
            type="button"
            className="btn"
            onClick={() => {
              edit({ ...draft.project, revision: project.revision });
              setDraft(null);
            }}
          >
            Restore draft
          </button>
          <button
            type="button"
            className="btn"
            onClick={() => {
              void clearDraft(project.id);
              setDraft(null);
            }}
          >
            Discard draft
          </button>
        </div>
      )}
      <div
        className={`editor__body${inspectorOpen ? "" : " editor__body--collapsed"}${drawer ? ` editor__body--drawer-${drawer}` : ""}`}
      >
        {drawer && <button type="button" className="editor__scrim" aria-label="Close panel" onClick={() => setDrawer(null)} />}
        <aside className="editor__glyphs" aria-label="Glyph grid">
          {variant && (
            <GlyphGrid
              glyphs={glyphs}
              metrics={variant.metrics}
              baseline={baseline}
              selection={selection}
              active={current?.name ?? null}
              previews={batchPreviews}
              onSelect={(names, name) => {
                setSelection(new Set(names));
                setSelected(name);
                setSpacingDraft(null);
                setSpacingAuto(null);
                setParams(DEFAULT_TRANSFORM);
                setShapeParams((s) => ({ ...DEFAULT_SHAPE, tool: s.tool }));
                setWeightParams((w) => ({ ...DEFAULT_WEIGHT, tool: w.tool }));
              }}
            />
          )}
        </aside>
        <main className="editor__canvas" aria-label="Glyph canvas">
          {current ? (
            <>
              <GlyphCanvas
                glyph={preview ?? shapePreview ?? weightPreview ?? spacingWorking ?? current}
                metrics={variant.metrics}
                xHeight={xHeight}
                onChange={commitGlyph}
                onSelectionChange={setCanvasSel}
              />
              <p className="editor__caption">
                {label(current)} · {current.name} · advance {current.advanceWidth}
              </p>
            </>
          ) : (
            <p className="state">This variant has no glyphs.</p>
          )}
        </main>
        <aside className="editor__inspector" aria-label="Tool inspector">
          <button
            type="button"
            className="link editor__collapse"
            aria-expanded={inspectorOpen}
            onClick={() => setInspectorOpen((o) => !o)}
          >
            {inspectorOpen ? "Collapse inspector ›" : "‹ Inspector"}
          </button>
          {inspectorOpen && (
            <>
              <VariantsPanel
                variants={variants}
                index={variantIndex}
                onSelect={switchVariant}
                onChange={(next, lbl, i) => {
                  edit({ ...project, variants: next }, lbl);
                  switchVariant(i);
                }}
              />
              <TransformPanel params={params} onParams={setParams} onApply={applyTransform} scopeLabel={scopeLabel} />
              <ShapePanel params={shapeParams} onParams={setShapeParams} onApply={applyShaping} scopeLabel={scopeLabel} />
              <WeightPanel params={weightParams} onParams={setWeightParams} onApply={applyWeightTool} scopeLabel={scopeLabel} />
              {current && (
                <AlignPanel multiGlyph={selection.size} glyph={current} sel={canvasSel} onAlign={onAlign} onDistribute={onDistribute} />
              )}
              {current && (
                <SpacingPanel
                  glyph={current}
                  working={spacingWorking}
                  onWorking={(g) => {
                    setSpacingDraft(g);
                    setSpacingAuto(null);
                  }}
                  onApply={applySpacing}
                  scopeLabel={batch ? scopeLabel : undefined}
                  batch={batch}
                  onAutoSpace={setSpacingAuto}
                />
              )}
              <Inspector project={project} onChange={edit} />
              {variant && (
                <ExportPanel issues={exportIssues} variantName={variant.styleName || variant.style} onJump={jumpToGlyph} projectId={project.id} variantIndex={variantIndex} variantCount={variants.length} dirty={dirty} variants={variants} licenseName={project.license.name} />
              )}
            </>
          )}
        </aside>
      </div>
      {showShortcuts && <ShortcutsOverlay onClose={() => setShowShortcuts(false)} />}
    </div>
  );
}
