# Verifying exported fonts

Automated tests (`server/font-export.test.ts`) re-parse exported TTF/OTF with opentype.js. For an independent check, run these manually (or in CI) after exporting:

```powershell
pip install fonttools brotli
ttx -l Untitled-Regular.ttf          # lists tables; fails on a malformed sfnt
ttx -o NUL Untitled-Regular.woff2    # decompresses and dumps WOFF2
```

Optionally validate with OTS (`ots-sanitize font.ttf`), which mirrors browser font sanitizing.

## Format notes

- opentype.js can only write CFF-based OpenType. TTF and WOFF2 are produced from that output with `fonteditor-core` (cubic curves are converted to quadratics for TTF).
- Exports use the **saved** project and are stored under `FONT_DESIGNER_EXPORTS` (default `<data dir>/exports`).
