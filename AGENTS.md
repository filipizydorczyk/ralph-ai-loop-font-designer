# Ralph (GitHub Copilot / Windows edition)

Ralph is an autonomous agent loop that runs GitHub Copilot repeatedly until all PRD items are complete. Each iteration is a fresh instance with clean context. Memory persists via git history, `scripts/ralph/progress.txt`, and `scripts/ralph/prd.json`.

## Commands (PowerShell)

```powershell
# Run Ralph loop (default 10 iterations)
.\scripts\ralph\ralph.ps1 [-MaxIterations 10] [-Model <name>]

# Flowchart dev server
cd flowchart; npm install; npm run dev
```

## Key Files

- `scripts/ralph/ralph.ps1` - the loop; spawns a fresh Copilot CLI per iteration
- `scripts/ralph/prompt.md` - instructions given to each iteration
- `scripts/ralph/prd.json` - user stories with `passes` status (create with the `ralph` skill)
- `scripts/ralph/progress.txt` - append-only learnings
- `.github/skills/{prd,ralph,dev-browser}/` - Copilot skills
- `.github/agents/ralph.agent.md` - custom agent for a single iteration
- `tasks/` - generated PRD markdown files

## Design references

- `design/<brand>/DESIGN.md` - design-system guidelines (colors, type, spacing, components) of big brands, from VoltAgent/awesome-design-md (MIT). When a task says "style like <brand>", read that file first.
- Use the `anti-ai-slop` skill for any frontend work.

## Patterns

- Stories must be small enough for one context window
- Work on ONE story per iteration; commit only when quality checks pass
- Update AGENTS.md files with reusable discoveries
- Shell is PowerShell on Windows: avoid `&&`, `jq`, and bash-only syntax
