# PRD: Self-Hosted Font Designer

## Introduction

A lightweight, modern, self-hosted web app for designing and exporting custom fonts. Users start from a bundled starter font or a Google Font (as a reference), reshape single or multiple glyphs with a set of outline tools, keep projects saved on the server, and export installable font files (TTF/OTF/WOFF2) with a ready-to-paste CSS `@font-face` guide. It is packaged with Docker and works offline except for Google Fonts browsing.

Single user, no authentication (intended for a trusted network / personal server).

## Goals

- Create a project from the bundled font with no internet access.
- Edit any glyph visually, and apply compatible edits to many glyphs at once.
- Persist projects across container restarts; save, reopen, rename, duplicate, delete.
- Export at least one valid, installable font format (target: TTF, OTF, WOFF2) with license metadata.
- Run with a single `docker compose up`, configurable port, health check, documented persistent storage.
- A distinctive, typography-led, keyboard-accessible UI that follows the design direction below.

## Design direction

`STYLE.md` does not exist in this repo; the design system source is `design/<brand>/DESIGN.md` (from awesome-design-md). Implementers MUST read these before UI work and also follow the `anti-ai-slop` skill:

- **Base: `design/apple/DESIGN.md`** - recessive chrome, a single interactive accent color, hairline dividers, no decorative gradients, no chrome shadows, light/dark canvas surfaces. The glyph canvas is the hero.
- **Tool panels: `design/figma/DESIGN.md`** - compact editor-style density for inspector/tool controls.
- Typography-led: the UI itself shows off type (large glyph specimens in the grid, specimen preview strip). Avoid purple gradients, glassmorphism, generic card grids and default Tailwind look.
- If a token conflicts between the two files, Apple wins. Record the final tokens (colors, type, spacing) in CSS variables in one place.

## Tech stack (decided)

- Frontend: TypeScript + React + Vite.
- Backend: Node.js + TypeScript (Fastify or Express), serving the built frontend and a JSON API.
- Font library: `opentype.js` for parsing, outline representation and TTF/OTF export; a proven WOFF2 compression library (e.g. `wawoff2` or `fonteditor-core`) for WOFF2. No hand-rolled font serialization.
- Storage: SQLite (e.g. `better-sqlite3`) in a mounted volume; exported files stored on disk in the same volume.
- Tests: Vitest for unit tests; existing repo tooling for lint/typecheck. Inspect the repo first and keep its conventions (the app should live in its own directory, e.g. `app/`).

## User Stories

### US-001: Scaffold app, tooling and design tokens
**Description:** As a developer, I want a runnable frontend+backend skeleton with design tokens so all later work builds on one base.

**Acceptance Criteria:**
- [ ] `app/` contains Vite+React+TS frontend and Node+TS backend; `npm run dev`, `build`, `test`, `lint`, `typecheck` scripts exist
- [ ] Backend serves built frontend and `GET /api/health` returning `{status:"ok"}`
- [ ] Design tokens (from Apple/Figma DESIGN.md) defined as CSS variables in one file; light and dark canvas supported
- [ ] Self-hosted UI fonts (no external font CDN at runtime)
- [ ] Typecheck/lint passes

### US-002: Bundled starter font
**Description:** As a user, I want a starter font bundled with the app so I can begin offline.

**Acceptance Criteria:**
- [ ] An open-licensed font (e.g. OFL) is bundled, with its license text and source recorded in a `LICENSES` note
- [ ] Backend can load it into the internal glyph model (unicode, advance width, outline contours with on/off-curve points)
- [ ] Unit test: loading the starter font yields glyphs for at least basic Latin (A-Z, a-z, 0-9)
- [ ] Typecheck/lint passes

### US-003: Internal glyph model and serialization
**Description:** As a developer, I need a font-independent glyph/project data model so tools and storage share one format.

**Acceptance Criteria:**
- [ ] Types for Project, Variant, Glyph, Contour, Point (with Bézier handles), metrics (unitsPerEm, ascender, descender), and license/source metadata
- [ ] Converters: opentype.js Font -> model and model -> opentype.js Font
- [ ] Round-trip unit test: starter font -> model -> font keeps glyph count and advance widths
- [ ] Typecheck/lint passes

### US-004: Project persistence API (SQLite)
**Description:** As a user, I want projects stored on the server so they survive restarts.

**Acceptance Criteria:**
- [ ] SQLite DB file path configurable via env var (default in `/data`)
- [ ] Endpoints: create, list, get, update (save), rename, duplicate, delete
- [ ] Saves are atomic (transaction); a failed save leaves the previous version intact
- [ ] Each save carries a revision number; stale-revision saves are rejected with a clear error
- [ ] Unit/API tests cover each endpoint and failed-save behavior
- [ ] Typecheck/lint passes

### US-005: Projects home screen
**Description:** As a user, I want to see, create, rename, duplicate and delete projects.

**Acceptance Criteria:**
- [ ] Project list with name, source font, last modified; empty, loading and error states
- [ ] "New project" flow offering Starter font (and Google Font when online, see US-007)
- [ ] Rename inline; duplicate creates a copy named "<name> copy"
- [ ] Delete requires a confirmation dialog naming the project
- [ ] Success/error toasts that are announced to screen readers
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-006: Create project from bundled font offline
**Description:** As a user, I want to start a project from the starter font with no internet.

**Acceptance Criteria:**
- [ ] Creating from starter font works with network blocked (no external requests made)
- [ ] New project opens in the editor with all starter glyphs loaded
- [ ] Source and license info of the starter font visible in project info
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-007: Google Fonts browsing and import
**Description:** As a user, I want to pick a Google Font as a starting reference when online.

**Acceptance Criteria:**
- [ ] Backend proxies the Google Fonts metadata API (API key optional via env var; documented); results cached on disk
- [ ] UI lists/searches fonts with a preview and shows family, designer and license where available
- [ ] Selecting a font downloads the font file server-side, validates it (US-009) and creates a project
- [ ] A visible notice states the font is a starting reference and redistribution depends on its license
- [ ] When offline or the API fails, a clear message appears, and starter font creation still works
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-008: Source and license metadata
**Description:** As a user, I want source and license info kept with the project and exports.

**Acceptance Criteria:**
- [ ] Project stores source (starter / Google Font name+URL / upload), original license name and text/URL when available, and user-editable copyright and license fields
- [ ] Info panel displays them; unknown license shown as "License unknown - check before redistributing"
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-009: Safe font file validation
**Description:** As an operator, I want imported files validated so unsupported or malicious files are handled safely.

**Acceptance Criteria:**
- [ ] Accepts TTF/OTF/WOFF (and WOFF2 if the library supports it); checks magic bytes, not just extension
- [ ] Max upload size enforced (configurable); parsing wrapped so parse errors return a 4xx with a readable message, never crash the server
- [ ] Unsupported formats (e.g. TTC, variable-axis fonts, color fonts) produce a clear "unsupported" message
- [ ] Unit tests for valid, truncated, wrong-type and oversize files
- [ ] Typecheck/lint passes

### US-010: Editor layout and unsaved-state handling
**Description:** As a user, I want a focused editor with clear save state.

**Acceptance Criteria:**
- [ ] Layout: glyph grid (side), large canvas (center, visual focus), tool inspector (side, collapsible)
- [ ] Header shows project name, variant selector, Save button, and a visible "Unsaved changes" / "Saved" / "Save failed - retry" indicator
- [ ] `beforeunload` and in-app navigation prompt when unsaved changes exist
- [ ] Optional local draft recovery (IndexedDB) after an interrupted or failed save, offered on reopening
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-011: Glyph grid with search and states
**Description:** As a user, I want to find and select glyphs quickly.

**Acceptance Criteria:**
- [ ] Grid renders each glyph as an SVG specimen cell with its character label
- [ ] Search by typed character or by `U+XXXX`/glyph name
- [ ] Distinct, non-color-only states: selected, edited (dot marker), missing (dashed outline)
- [ ] Click selects; Shift-click range; Ctrl/Cmd-click toggles (multi-selection); grid is keyboard navigable (arrow keys, Space/Enter)
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-012: Glyph canvas rendering, zoom, pan, grid and guides
**Description:** As a user, I want to see and navigate a glyph accurately.

**Acceptance Criteria:**
- [ ] Opening a glyph renders outline, points, handles, baseline/ascender/descender/x-height guides, advance width and side bearings
- [ ] Zoom (wheel, +/-, fit) and pan (Space-drag / middle drag); toggleable grid and guides with snap
- [ ] Canvas has an accessible label and keyboard zoom/pan shortcuts
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-013: Undo/redo and operation history
**Description:** As a user, I want every edit undoable so nothing is destructive.

**Acceptance Criteria:**
- [ ] Command-based history per project session; Ctrl/Cmd+Z, Ctrl/Cmd+Shift+Z (and Ctrl+Y)
- [ ] A multi-glyph edit is a single undo step
- [ ] Undo/redo buttons with disabled states; history cleared only on project close
- [ ] Unit tests for push/undo/redo/branching
- [ ] Typecheck/lint passes

### US-014: Point and Bézier handle editing
**Description:** As a user, I want to edit outline points and handles directly.

**Acceptance Criteria:**
- [ ] Select, drag points and handles; marquee-select multiple points; nudge with arrow keys (Shift = larger step)
- [ ] Add point on a segment, delete point, toggle point between corner and smooth
- [ ] Contours stay closed and valid after edits
- [ ] Edits are undoable
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-015: Transform tools (move, scale, rotate, skew)
**Description:** As a user, I want to transform a glyph or selected points numerically or with handles.

**Acceptance Criteria:**
- [ ] Inspector has numeric inputs for X/Y offset, scale % (uniform/non-uniform), rotation degrees, skew degrees, with defaults and a Reset button
- [ ] Live preview while adjusting; Apply commits, Cancel reverts
- [ ] Applies to selected points, or whole glyph if none selected
- [ ] Pure transform functions unit-tested
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-016: Spacing tools (advance width and side bearings)
**Description:** As a user, I want to adjust advance width and side bearings.

**Acceptance Criteria:**
- [ ] Inputs for advance width, LSB, RSB; changing LSB shifts outline, RSB changes advance
- [ ] "Auto-space" option sets bearings by a chosen value; previewable and resettable
- [ ] Unit tests for bearing math
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-017: Multi-glyph apply
**Description:** As a user, I want to apply an edit to all selected glyphs.

**Acceptance Criteria:**
- [ ] When multiple glyphs are selected, inspector shows "Applies to N glyphs"
- [ ] Transform, spacing and the tools from US-018/US-019 can be applied across the selection with proportions preserved per glyph (scale relative to each glyph's own bounds)
- [ ] Preview shows the effect in the grid specimens before commit; incompatible tools are disabled with an explanation
- [ ] One undo step reverts the whole batch
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-018: Outline shaping tools (corners, smooth, simplify)
**Description:** As a user, I want to round or sharpen corners, smooth curves and simplify outlines.

**Acceptance Criteria:**
- [ ] Round corners (radius), sharpen corners, smooth curve (strength), simplify (tolerance) with sensible defaults, preview and reset
- [ ] Simplify never changes contour closure or reduces a contour below 3 points
- [ ] Unit tests on geometry functions
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-019: Weight, slant and mirror tools
**Description:** As a user, I want to change stroke thickness, slant and mirror glyphs.

**Acceptance Criteria:**
- [ ] Expand/contract outline by a distance (offsetting, using a reliable geometry library; documented limits)
- [ ] Slant by degrees around baseline; mirror horizontal/vertical
- [ ] Preview, apply and reset; results remain valid closed contours
- [ ] Unit tests for slant and mirror; offset smoke-tested on several glyphs
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-020: Align and distribute
**Description:** As a user, I want to align and distribute selected glyphs or outlines.

**Acceptance Criteria:**
- [ ] Align left/center/right/top/middle/baseline for selected points/contours within a glyph; for multiple glyphs, align outlines within their advance box
- [ ] Distribute selected contours evenly horizontally/vertically (3+ items)
- [ ] Unit tests; undoable
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-021: Variants (regular, bold, italic)
**Description:** As a user, I want separate variants I can edit independently.

**Acceptance Criteria:**
- [ ] Project has variants (default: Regular); create (blank copy of existing variant), rename, delete (with confirmation)
- [ ] Switching variant swaps all glyph data; edits to one never change another
- [ ] Style name and weight/italic flags map to the exported font (usWeightClass, italic bit)
- [ ] UI states this is a style-linked set, not a variable font
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-022: Export validation
**Description:** As a user, I want export blockers explained before export.

**Acceptance Criteria:**
- [ ] Checks: `.notdef` and space present, valid unique unicode mapping, no open contours, no empty glyph with non-space unicode, advance widths >= 0, family/style name set, license/copyright present (warning)
- [ ] Blockers vs warnings listed with glyph links that jump to the glyph and an actionable fix hint
- [ ] Export is disabled while blockers exist
- [ ] Unit tests per rule
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-023: Font export (TTF, OTF, WOFF2)
**Description:** As a user, I want to export installable font files.

**Acceptance Criteria:**
- [ ] Export per variant or all variants to TTF, OTF and WOFF2 (any format unsupported by the library is hidden and documented)
- [ ] Name table includes family, style, copyright and license info; files stored in the persistent exports directory and downloadable
- [ ] Test: exported TTF re-parses with opentype.js and matches glyph count and advance widths; verified with an independent validator (e.g. `fontTools` or OTS) once in a documented manual/CI step
- [ ] Typecheck/lint passes

### US-024: Export guide with @font-face example
**Description:** As a user, I want guidance for using the font on a website.

**Acceptance Criteria:**
- [ ] After export, a panel shows a copy-able `@font-face` snippet using the actual exported filename(s) (woff2 first, then ttf/otf fallback), `font-weight`, `font-style`, `font-display: swap`, and a `font-family` usage example
- [ ] Short install steps (copy files, reference CSS) and a license reminder
- [ ] A live preview text area renders with the exported font
- [ ] Unit test: snippet generator output for sample names
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-025: Keyboard shortcuts and accessibility
**Description:** As a keyboard/assistive-technology user, I want all controls reachable and labeled.

**Acceptance Criteria:**
- [ ] Shortcuts: save, undo/redo, zoom, tool switching, select all, delete, export; "?" opens a shortcuts overlay; shortcuts also shown in tooltips
- [ ] All controls keyboard operable with visible focus rings; labels/ARIA for inputs, dialogs trap focus and restore it
- [ ] Respects `prefers-reduced-motion`; contrast meets WCAG AA
- [ ] Automated a11y check (e.g. axe) passes on projects and editor screens
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-026: Responsive layout and states polish
**Description:** As a user, I want the app usable on narrower screens with good empty/loading/error states.

**Acceptance Criteria:**
- [ ] Below ~900px the grid and inspector become drawers; canvas stays primary
- [ ] Every async surface has loading, empty, error and success states
- [ ] UI reviewed against `anti-ai-slop` checklist and the chosen DESIGN.md tokens
- [ ] Typecheck/lint passes
- [ ] Verify in browser using dev-browser skill

### US-027: Docker packaging and docs
**Description:** As an operator, I want to self-host with one command and keep my data.

**Acceptance Criteria:**
- [ ] Multi-stage `Dockerfile` (non-root user) and `docker-compose.yml` with a named/bind volume at `/data` (DB and exports), `PORT` env var (default 3000) and `HEALTHCHECK` hitting `/api/health`
- [ ] `docker compose up --build` starts the app; project created, container restarted, project still present (verified)
- [ ] `README` section documents: setup, env vars, storage layout, backup/restore (stop container or use SQLite `.backup`, copy `/data`), updating, Google API key, offline behavior, licensing note
- [ ] `.dockerignore` and `.env.example` included
- [ ] Typecheck/lint passes

### US-028: End-to-end acceptance test
**Description:** As a maintainer, I want an automated check of the main acceptance flow.

**Acceptance Criteria:**
- [ ] E2E (Playwright or equivalent) covers: create from starter offline, edit one glyph, apply an edit to multiple glyphs, save, reload, rename, export TTF, delete with confirmation
- [ ] Test runs in CI/documented command and passes
- [ ] Typecheck/lint passes

## Functional Requirements

- FR-1: Projects can be created from the bundled starter font or a Google Font; saved, reopened, renamed, duplicated, and deleted (with confirmation).
- FR-2: Project data persists in SQLite under a mounted volume; saves are atomic and failures are surfaced without losing prior data.
- FR-3: Unsaved changes are always visibly indicated and guarded on navigation/close.
- FR-4: The starter font is bundled; core editing and project management work with no internet.
- FR-5: Google Fonts are listed with source/license info when online; imported fonts are labelled as a starting reference.
- FR-6: Imported files are validated by signature, size and parse; unsupported formats yield clear errors.
- FR-7: The glyph grid is searchable by character/code point and shows selected, edited and missing states.
- FR-8: The glyph canvas supports zoom, pan, grid, guides, snapping, undo and redo.
- FR-9: Multi-selection of glyphs is supported and compatible edits apply to all selected, with preview and a single undo step.
- FR-10: Tools: move, scale, rotate, skew, advance/side bearings, point and handle editing, round/sharpen corners, smooth, simplify, expand/contract, slant, mirror, align, distribute.
- FR-11: Each tool offers sensible defaults, preview, apply/cancel and reset.
- FR-12: Variants (regular/bold/italic) can be created, renamed, edited independently and deleted.
- FR-13: Export validates glyphs and lists blockers/warnings with actionable fixes.
- FR-14: Export produces TTF, OTF and WOFF2 where the libraries support them, with name/license metadata.
- FR-15: After export, the UI shows an `@font-face` example using the real filename.
- FR-16: Keyboard shortcuts exist for common actions and are discoverable in the UI.
- FR-17: The app is packaged with Docker and docker compose with a configurable port and a health check.
- FR-18: Documentation covers storage layout and backups.

## Non-Goals

- No user accounts, authentication or multi-user collaboration.
- No full professional variable-font (fvar/gvar) workflow; no OpenType layout features (kerning, ligatures, GPOS/GSUB) in v1.
- No color fonts, TTC collections, or hinting editor (auto/no hinting only).
- No automatic font design generation or AI features.
- No redistribution of Google Fonts or license checking beyond displaying available metadata.
- No cloud hosting or sync.

## Technical Considerations

- opentype.js is the model/export base; verify that its TTF export of quadratic vs cubic outlines is handled (convert cubic -> quadratic for TTF, or prefer OTF/CFF) and document the choice.
- Outline offsetting and boolean operations need a geometry library (e.g. `paper.js` or `clipper-lib`); evaluate and record the decision in the README.
- Keep glyph geometry in font units (unitsPerEm); SVG canvas flips the Y axis.
- Performance: editing a glyph and re-rendering the grid should stay smooth for ~500 glyphs (virtualize the grid).
- Google Fonts requires internet; cache downloaded font files and metadata in `/data/cache`.
- Inspect the existing repo first (it contains Ralph tooling and `flowchart/`); place the app in its own directory and do not break existing scripts.

## Success Metrics

- Offline: project created from the starter font and opened in under 3 seconds locally.
- All acceptance criteria below verified via the E2E test.
- Exported TTF installs and renders in an OS font picker and in a browser via `@font-face`.
- `docker compose up` to usable app in a few minutes; data survives `docker compose restart`.
- Zero axe critical/serious violations on the main screens.

## Acceptance Criteria (overall)

- [ ] Create a project from the bundled font without internet
- [ ] Edit one glyph and apply an edit to multiple selected glyphs
- [ ] Save, reopen, rename, delete projects
- [ ] Google Fonts selection works online and shows source/license details
- [ ] At least one export format produces a valid installable font
- [ ] Export guidance includes a working `@font-face` example
- [ ] Docker setup builds and runs; data survives restarts
- [ ] Design follows the chosen `design/*/DESIGN.md` and `anti-ai-slop`

## Open Questions

- Which starter font to bundle (candidates: Inter, Source Sans 3, a simple OFL display face)? Needs an OFL font with solid Latin coverage.
- Should the Google Fonts API key be required, or fall back to a bundled static font list when absent?
- Is a Unicode range beyond basic Latin (Latin-1/Latin Extended) expected in v1?
- Preferred geometry library for offsetting (paper.js vs clipper) after a quick spike?
