import { useCallback, useEffect, useRef, useState } from "react";
import {
  createGoogleProject,
  createStarterProject,
  deleteProject,
  duplicateProject,
  getProject,
  type GoogleFont,
  listProjects,
  searchGoogleFonts,
  type ProjectDetail,
  renameProject,
  type ProjectSummary,
  updateMetadata,
} from "./api";

const UNKNOWN_LICENSE = "License unknown - check before redistributing";

function MetadataPanel({
  project,
  onChange,
}: {
  project: ProjectDetail;
  onChange: (p: ProjectDetail) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [copyright, setCopyright] = useState("");
  const [licName, setLicName] = useState("");
  const [licUrl, setLicUrl] = useState("");
  const [licText, setLicText] = useState("");
  const { source, license } = project;
  const sourceLabel = { bundled: "Bundled starter font", "google-fonts": "Google Fonts", upload: "Uploaded file" }[
    source.kind as "bundled" | "google-fonts" | "upload"
  ];

  function startEdit() {
    setCopyright(project.copyright ?? "");
    setLicName(license.name);
    setLicUrl(license.url ?? "");
    setLicText(license.text ?? "");
    setError(null);
    setEditing(true);
  }

  function save(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    updateMetadata(project.id, project.revision, {
      copyright,
      license: { name: licName, url: licUrl, text: licText },
    }).then(
      (updated) => {
        setSaving(false);
        setEditing(false);
        onChange({ ...project, ...updated });
      },
      (err: Error) => {
        setSaving(false);
        setError(err.message);
      },
    );
  }

  return (
    <section aria-labelledby="info-title" className="info">
      <h2 id="info-title" className="info__title">
        Project info
      </h2>
      {editing ? (
        <form onSubmit={save} className="info__form">
          <label className="field">
            <span>Copyright</span>
            <input type="text" value={copyright} maxLength={1000} onChange={(e) => setCopyright(e.target.value)} />
          </label>
          <label className="field">
            <span>License name</span>
            <input type="text" value={licName} maxLength={200} onChange={(e) => setLicName(e.target.value)} />
          </label>
          <label className="field">
            <span>License URL</span>
            <input type="text" value={licUrl} maxLength={500} onChange={(e) => setLicUrl(e.target.value)} />
          </label>
          <label className="field">
            <span>License text</span>
            <textarea value={licText} rows={5} maxLength={50000} onChange={(e) => setLicText(e.target.value)} />
          </label>
          {error && <p role="alert">{error}</p>}
          <div className="row__actions">
            <button type="submit" className="btn btn--primary" disabled={saving}>
              {saving ? "Saving…" : "Save"}
            </button>
            <button type="button" className="btn" onClick={() => setEditing(false)} disabled={saving}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          <dl className="info__list">
            <dt>Source</dt>
            <dd>
              {sourceLabel}: {source.name}
              {source.url && (
                <>
                  {" "}
                  (<a href={source.url}>link</a>)
                </>
              )}
            </dd>
            <dt>Copyright</dt>
            <dd>{project.copyright || "Not set"}</dd>
            <dt>License</dt>
            <dd>
              {license.name.trim() ? license.name : <strong>{UNKNOWN_LICENSE}</strong>}
              {license.url && (
                <>
                  {" "}
                  (<a href={license.url}>link</a>)
                </>
              )}
              {license.text && (
                <details>
                  <summary>License text</summary>
                  <pre className="info__text">{license.text}</pre>
                </details>
              )}
            </dd>
          </dl>
          <button type="button" className="btn" onClick={startEdit}>
            Edit copyright and license
          </button>
        </>
      )}
    </section>
  );
}

interface Toast {
  id: number;
  kind: "success" | "error";
  text: string;
}

const dateFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });

function Dialog({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);
  return (
    <dialog
      ref={ref}
      className="dialog"
      aria-labelledby="dialog-title"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
    >
      <h2 id="dialog-title" className="dialog__title">
        {title}
      </h2>
      {children}
    </dialog>
  );
}

function GooglePicker({
  selected,
  onSelect,
}: {
  selected: string | null;
  onSelect: (family: string) => void;
}) {
  const [query, setQuery] = useState("");
  const [state, setState] = useState<
    { status: "loading" } | { status: "error"; message: string } | { status: "ready"; fonts: GoogleFont[] }
  >({ status: "loading" });

  useEffect(() => {
    const timer = setTimeout(() => {
      searchGoogleFonts(query).then(
        (fonts) => setState({ status: "ready", fonts }),
        (err: Error) => setState({ status: "error", message: err.message }),
      );
    }, 250);
    return () => clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    if (state.status !== "ready" || state.fonts.length === 0) return;
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href =
      "https://fonts.googleapis.com/css2?" +
      state.fonts.map((f) => `family=${encodeURIComponent(f.family).replace(/%20/g, "+")}`).join("&") +
      "&display=swap";
    document.head.appendChild(link);
    return () => link.remove();
  }, [state]);

  return (
    <div className="gf">
      <p className="gf__notice">
        A Google Font is a starting reference. Whether you may redistribute your modified font depends on the
        font’s license.
      </p>
      <label className="field">
        <span>Search Google Fonts</span>
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="e.g. Roboto Mono"
        />
      </label>
      {state.status === "loading" && <p role="status">Loading Google Fonts…</p>}
      {state.status === "error" && (
        <p role="alert" className="gf__error">
          {navigator.onLine ? state.message : "You are offline. Google Fonts needs an internet connection."} You
          can still start from the starter font.
        </p>
      )}
      {state.status === "ready" &&
        (state.fonts.length === 0 ? (
          <p role="status">No fonts match “{query}”.</p>
        ) : (
          <ul className="gf__list" aria-label="Google Fonts">
            {state.fonts.map((f) => (
              <li key={f.family}>
                <label className="gf__item">
                  <input
                    type="radio"
                    name="google-family"
                    checked={selected === f.family}
                    onChange={() => onSelect(f.family)}
                  />
                  <span className="gf__preview" style={{ fontFamily: `"${f.family}", sans-serif` }}>
                    {f.family}
                  </span>
                  <small>
                    {[f.designer, f.license, f.category].filter(Boolean).join(" · ") || "Details unavailable"}
                  </small>
                </label>
              </li>
            ))}
          </ul>
        ))}
    </div>
  );
}

function NewProjectDialog({
  onCreate,
  onClose,
}: {
  onCreate: (name: string, googleFamily: string | null) => Promise<void>;
  onClose: () => void;
}) {
  const [name, setName] = useState("My font");
  const [busy, setBusy] = useState(false);
  const [source, setSource] = useState<"starter" | "google">("starter");
  const [family, setFamily] = useState<string | null>(null);
  const canCreate = !busy && name.trim() && (source === "starter" || family);
  return (
    <Dialog title="New project" onClose={onClose}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!canCreate) return;
          setBusy(true);
          await onCreate(name.trim(), source === "google" ? family : null);
          setBusy(false);
        }}
      >
        <label className="field">
          <span>Project name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus required maxLength={200} />
        </label>
        <fieldset className="field">
          <legend>Start from</legend>
          <label className="choice">
            <input
              type="radio"
              name="source"
              checked={source === "starter"}
              onChange={() => setSource("starter")}
            />
            <span>
              Starter font
              <small>IBM Plex Mono Regular, bundled. Works offline.</small>
            </span>
          </label>
          <label className="choice">
            <input
              type="radio"
              name="source"
              checked={source === "google"}
              onChange={() => setSource("google")}
            />
            <span>
              Google Font
              <small>Pick a family from Google Fonts. Needs an internet connection.</small>
            </span>
          </label>
        </fieldset>
        {source === "google" && <GooglePicker selected={family} onSelect={setFamily} />}
        <div className="dialog__actions">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={!canCreate}>
            {busy ? (source === "google" ? "Downloading font…" : "Creating…") : "Create project"}
          </button>
        </div>
      </form>
    </Dialog>
  );
}
function ProjectRow({
  project,
  onRename,
  onDuplicate,
  onDelete,
}: {
  project: ProjectSummary;
  onRename: (p: ProjectSummary, name: string) => Promise<void>;
  onDuplicate: (p: ProjectSummary) => void;
  onDelete: (p: ProjectSummary) => void;
}) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(project.name);

  async function commit() {
    const next = draft.trim();
    setEditing(false);
    if (next && next !== project.name) await onRename(project, next);
    else setDraft(project.name);
  }

  return (
    <li className="row">
      <div className="row__name">
        {editing ? (
          <input
            className="row__input"
            aria-label={`New name for ${project.name}`}
            value={draft}
            autoFocus
            maxLength={200}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") void commit();
              if (e.key === "Escape") {
                setEditing(false);
                setDraft(project.name);
              }
            }}
          />
        ) : (
          <a className="row__title" href={`#/project/${project.id}`}>
            {project.name}
          </a>
        )}
      </div>
      <span className="row__meta">{project.source.name}</span>
      <time className="row__meta" dateTime={project.updatedAt}>
        {dateFormat.format(new Date(project.updatedAt))}
      </time>
      <div className="row__actions">
        <button
          className="link"
          onClick={() => {
            setDraft(project.name);
            setEditing(true);
          }}
          aria-label={`Rename ${project.name}`}
        >
          Rename
        </button>
        <button className="link" onClick={() => onDuplicate(project)} aria-label={`Duplicate ${project.name}`}>
          Duplicate
        </button>
        <button className="link link--danger" onClick={() => onDelete(project)} aria-label={`Delete ${project.name}`}>
          Delete
        </button>
      </div>
    </li>
  );
}

function useHashRoute() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const onChange = () => setHash(window.location.hash);
    window.addEventListener("hashchange", onChange);
    return () => window.removeEventListener("hashchange", onChange);
  }, []);
  return hash;
}

function ProjectView({ id }: { id: string }) {
  const [state, setState] = useState<
    { status: "loading" } | { status: "error"; message: string } | { status: "ready"; project: ProjectDetail }
  >({ status: "loading" });

  useEffect(() => {
    getProject(id).then(
      (project) => setState({ status: "ready", project }),
      (err: Error) => setState({ status: "error", message: err.message }),
    );
  }, [id]);

  return (
    <div className="shell">
      <header className="shell__bar">
        <a className="shell__brand" href="#/">
          Font Designer
        </a>
      </header>
      <main className="home">
        {state.status === "loading" && (
          <p className="state" role="status">
            Loading project…
          </p>
        )}
        {state.status === "error" && (
          <div className="state" role="alert">
            <p>Could not open the project. {state.message}</p>
            <a className="btn" href="#/">
              Back to projects
            </a>
          </div>
        )}
        {state.status === "ready" && <ProjectDetails project={state.project} />}
      </main>
    </div>
  );
}

function ProjectDetails({ project: initial }: { project: ProjectDetail }) {
  const [project, setProject] = useState(initial);
  const variant = project.variants[0];
  const glyphs = variant?.glyphs ?? [];
  return (
    <>
      <div className="home__head">
        <h1 className="home__title">{project.name}</h1>
        <a className="btn" href="#/">
          Back to projects
        </a>
      </div>
      <MetadataPanel project={project} onChange={setProject} />
      <ul className="glyphs" aria-label="Glyphs">
        {glyphs.map((g) => (
          <li key={g.name} className="glyphs__item" title={g.name}>
            {g.unicode !== null ? String.fromCodePoint(g.unicode) : g.name}
          </li>
        ))}
      </ul>
    </>
  );
}

export default function App() {
  const hash = useHashRoute();
  const match = /^#\/project\/([\w-]+)$/.exec(hash);
  if (match) return <ProjectView id={match[1]} />;
  return <Home />;
}

function Home() {
  const [projects, setProjects] = useState<ProjectSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [creating, setCreating] = useState(false);
  const [deleting, setDeleting] = useState<ProjectSummary | null>(null);
  const toastId = useRef(0);

  const toast = useCallback((kind: Toast["kind"], text: string) => {
    const id = ++toastId.current;
    setToasts((t) => [...t, { id, kind, text }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), 5000);
  }, []);

  const load = useCallback(async () => {
    try {
      setProjects(await listProjects());
      setLoadError(null);
    } catch (err) {
      setLoadError((err as Error).message);
    }
  }, []);

  useEffect(() => {
    listProjects().then(
      (list) => setProjects(list),
      (err: Error) => setLoadError(err.message),
    );
  }, []);

  async function run(action: () => Promise<unknown>, success: string) {
    try {
      await action();
      toast("success", success);
    } catch (err) {
      toast("error", (err as Error).message);
    }
    await load();
  }

  return (
    <div className="shell">
      <header className="shell__bar">
        <span className="shell__brand">Font Designer</span>
      </header>
      <main className="home">
        <div className="home__head">
          <h1 className="home__title">Projects</h1>
          <button className="btn btn--primary" onClick={() => setCreating(true)}>
            New project
          </button>
        </div>

        {loadError ? (
          <div className="state" role="alert">
            <p>Could not load projects. {loadError}</p>
            <button className="btn" onClick={() => void load()}>
              Try again
            </button>
          </div>
        ) : projects === null ? (
          <p className="state" role="status">
            Loading projects…
          </p>
        ) : projects.length === 0 ? (
          <div className="state">
            <p className="state__lead">No projects yet.</p>
            <p>Start from the bundled starter font to shape your own typeface.</p>
            <button className="btn btn--primary" onClick={() => setCreating(true)}>
              New project
            </button>
          </div>
        ) : (
          <>
            <div className="row row--head" aria-hidden="true">
              <span>Name</span>
              <span>Source font</span>
              <span>Last modified</span>
              <span />
            </div>
            <ul className="list">
              {projects.map((p) => (
                <ProjectRow
                  key={p.id}
                  project={p}
                  onRename={(proj, name) =>
                    run(() => renameProject(proj.id, proj.revision, name), `Renamed to “${name}”.`)
                  }
                  onDuplicate={(proj) =>
                    run(() => duplicateProject(proj.id), `Duplicated “${proj.name}”.`)
                  }
                  onDelete={setDeleting}
                />
              ))}
            </ul>
          </>
        )}
      </main>

      {creating && (
        <NewProjectDialog
          onClose={() => setCreating(false)}
          onCreate={async (name, family) => {
            try {
              const created = family ? await createGoogleProject(name, family) : await createStarterProject(name);
              setCreating(false);
              window.location.hash = `#/project/${created.id}`;
            } catch (err) {
              toast("error", (err as Error).message);
            }
          }}
        />
      )}

      {deleting && (
        <Dialog title={`Delete “${deleting.name}”?`} onClose={() => setDeleting(null)}>
          <p>This permanently removes the project “{deleting.name}” and all its glyph edits.</p>
          <div className="dialog__actions">
            <button className="btn" onClick={() => setDeleting(null)}>
              Cancel
            </button>
            <button
              className="btn btn--danger"
              onClick={async () => {
                const target = deleting;
                setDeleting(null);
                await run(() => deleteProject(target.id), `Deleted “${target.name}”.`);
              }}
            >
              Delete project
            </button>
          </div>
        </Dialog>
      )}

      <div className="toasts" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast toast--${t.kind}`} role={t.kind === "error" ? "alert" : undefined}>
            {t.text}
          </div>
        ))}
      </div>
    </div>
  );
}
