---
name: dev-browser
description: "Verify UI changes in a real browser: open the dev server page, interact, check results, take screenshots. Use when a user story says 'Verify in browser using dev-browser skill' or when UI changes must be visually checked."
user-invocable: true
---

# Dev Browser Verification

Verify frontend changes in a real browser. Prefer, in order:

1. A browser/Playwright MCP tool if one is available in this session.
2. Otherwise, a throwaway Playwright script (works headless, so it also works inside the Ralph loop).

## Playwright fallback (Windows / PowerShell)

1. Start the dev server in the background (e.g. `Start-Process npm -ArgumentList 'run','dev' -PassThru`) and note its PID; wait until the URL responds (`Invoke-WebRequest`).
2. Install Playwright once (outside the project's dependencies if possible):
   ```powershell
   npm install --no-save playwright
   npx playwright install chromium
   ```
3. Write a small script under `$env:TEMP` (not in the repo), e.g.:
   ```js
   const { chromium } = require('playwright');
   (async () => {
     const b = await chromium.launch();
     const p = await b.newPage();
     await p.goto('http://localhost:5173');
     // interact + assert here
     await p.screenshot({ path: 'check.png' });
     await b.close();
   })();
   ```
4. Run it with `node`, inspect the screenshot/assertions, and confirm each acceptance criterion visually.
5. Stop the dev server with `Stop-Process -Id <PID>` and delete temporary files.

Report what you verified (and any failures) in your progress notes. A UI story is not done until verification passes.
