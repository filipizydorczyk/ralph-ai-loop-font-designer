# Font Designer — built by an AI loop

A self-hosted web app for designing and exporting custom fonts: start from a bundled font or a Google Font, edit glyph outlines, save projects, and export TTF/OTF/WOFF2 with a ready-to-paste `@font-face` snippet. Setup, environment variables and backups: [`app/README.md`](app/README.md).

This whole app was written autonomously by an AI loop, [Ralph](https://github.com/snarktank/ralph), driving GitHub Copilot through 28 user stories from [`tasks/prd-font-designer.md`](tasks/prd-font-designer.md). It was my first attempt at using an AI loop, done purely out of curiosity.

| Projects | Glyph editor |
|---|---|
| ![Projects](app/docs/screenshots/projects.png) | ![Glyph editor](app/docs/screenshots/editor.png) |
| **Multi-glyph editing** | **Export and website guide** |
| ![Multi-select editing](app/docs/screenshots/multi-select.png) | ![Export guide](app/docs/screenshots/export.png) |

Design inputs: the visual direction comes from the design-system guidelines in [`design/`](design/) (Apple as the base, Figma for the compact tool panels), taken from [VoltAgent/awesome-design-md](https://github.com/VoltAgent/awesome-design-md) (MIT). The UI was also steered by the `anti-ai-slop` skill in [`.github/skills/anti-ai-slop`](.github/skills/anti-ai-slop/SKILL.md), a third-party skill I added to the repo to avoid generic AI-looking interfaces.

Run without Docker (from `app/`): `npm ci; npm run build; $env:FONT_DESIGNER_DB="$PWD\data\projects.db"; npm start`, then open http://localhost:3001.

---

# About the Ralph setup used (original README)
# Ralph for GitHub Copilot (Windows)

Adapted from [snarktank/ralph](https://github.com/snarktank/ralph) (MIT, see `LICENSE.ralph`). Ralph runs GitHub Copilot repeatedly until every story in `prd.json` passes. Each iteration is a fresh instance; memory lives in git history, `scripts/ralph/progress.txt` and `scripts/ralph/prd.json`.

## What changed vs. upstream

| Upstream | Here |
|---|---|
| `ralph.sh` (bash + jq) | `scripts/ralph/ralph.ps1` (PowerShell 5.1/7, no jq) |
| Amp / Claude Code CLI | GitHub Copilot CLI (`copilot -p ... --allow-all`) |
| `prompt.md` / `CLAUDE.md` | `scripts/ralph/prompt.md` (Copilot version) |
| `skills/` copied to `~/.claude` | `.github/skills/{prd,ralph,dev-browser}` (auto-discovered by Copilot) |
| Amp-only `dev-browser` skill | `.github/skills/dev-browser` (Playwright-based) |
| – | `.github/agents/ralph.agent.md` custom agent |

## Prerequisites

- A **git repository** with at least one commit (`git init`, then commit) in the project root.
- GitHub Copilot signed in (the desktop app already is). The CLI is bundled with the app at
  `%LOCALAPPDATA%\copilot-sdk\cli\<version>\copilot.exe`; `ralph.ps1` finds it automatically.
  To use `copilot` from any terminal: `winget install GitHub.Copilot`.
- Node.js only if your project / the flowchart / browser checks need it.

## Workflow

1. **Create a PRD** – in Copilot chat: `Load the prd skill and create a PRD for <feature>` → `tasks/prd-<feature>.md`
2. **Convert** – `Load the ralph skill and convert tasks/prd-<feature>.md to scripts/ralph/prd.json`
3. **Run the loop**
   ```powershell
   .\scripts\ralph\ralph.ps1 -MaxIterations 10
   # optional: -Model claude-sonnet-5.5   -CopilotPath C:\path\to\copilot.exe
   ```
   If scripts are blocked: `powershell -ExecutionPolicy Bypass -File .\scripts\ralph\ralph.ps1`

### Running it from the desktop chat

Ask Copilot in chat: *"Run `.\scripts\ralph\ralph.ps1 -MaxIterations 10` as a detached background command and report progress."* The chat runs the same script, which spawns fresh bundled-CLI instances, so behavior matches upstream. Note `--allow-all` gives each iteration full tool/path/URL permissions; use a dedicated git branch/repo.

## Debugging

```powershell
(Get-Content scripts\ralph\prd.json -Raw | ConvertFrom-Json).userStories | Select id,title,passes
Get-Content scripts\ralph\progress.txt
git log --oneline -10
```

## Notes

- Stories must be small enough for one context window.
- Archiving: when `branchName` changes, the previous `prd.json`/`progress.txt` go to `scripts/ralph/archive/YYYY-MM-DD-<feature>/`.
- `flowchart/` is the upstream interactive diagram (`cd flowchart; npm install; npm run dev`).

