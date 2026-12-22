# Font Designer

Self-hosted web app to import a font, edit glyphs and export TTF/OTF/WOFF2.

## Setup

```sh
cp .env.example .env    # optional
docker compose up --build
```

Open http://localhost:3000. Without Docker: `npm ci; npm run build; npm start` (port 3001 unless `PORT` is set; set `FONT_DESIGNER_DB` to a writable path, default `/data/projects.db`).

Development: `npm run dev`. Checks: `npm run typecheck`, `npm run lint`, `npm test`.

End-to-end acceptance test (Playwright, offline; uses a temp database): `npm run build; npx playwright install chromium; npm run test:e2e`. In CI run the same three commands after `npm ci`.

## Environment variables

| Variable | Default | Purpose |
|---|---|---|
| `PORT` | `3000` in Docker (`3001` outside) | HTTP port |
| `FONT_DESIGNER_DB` | `/data/projects.db` | SQLite database file |
| `FONT_DESIGNER_EXPORTS` | `<db dir>/exports` | Exported font files |
| `FONT_DESIGNER_CACHE` | `<db dir>/cache` | Google Fonts list/file cache |
| `GOOGLE_FONTS_API_KEY` | empty | Optional Google Fonts Developer API key |
| `FONT_MAX_UPLOAD_BYTES` | `10485760` | Max size of imported font files |

## Storage layout

Everything persistent lives in the `/data` volume (named volume `font-designer-data` in `docker-compose.yml`; swap for a bind mount such as `./data:/data` if preferred, owned by uid 1000):

```
/data/projects.db   SQLite database (all projects)
/data/exports/      exported font files
/data/cache/        Google Fonts cache (safe to delete)
```

## Backup and restore

- Backup: stop the container (`docker compose stop`), copy the volume contents, start again. Or take a consistent live copy with SQLite: `sqlite3 /data/projects.db ".backup /data/backup.db"`, then copy that file out.
- Restore: stop the container, put `projects.db` (and `exports/`) back into the volume, start the container.

## Updating

```sh
git pull
docker compose up --build -d
```

The `/data` volume is kept across rebuilds.

## Google Fonts

Browsing works without a key. For higher reliability set `GOOGLE_FONTS_API_KEY` in `.env` (Google Fonts Developer API key).

## Offline behavior

Creating a project from the bundled starter font (IBM Plex Mono) and all editing/exporting work fully offline. Only the Google Fonts picker needs internet; it shows an error and previously cached fonts remain usable. UI fonts are self-hosted.

## Licensing note

Fonts keep their own licenses. Each project records its source and license; check that the license (e.g. SIL OFL, which may restrict use of the Reserved Font Name for modified versions) permits your modification and redistribution before publishing an exported font. The bundled IBM Plex Mono is OFL 1.1 (see `server/assets/OFL.txt`).
