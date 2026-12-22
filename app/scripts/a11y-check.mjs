// Runs axe-core on the projects and editor screens of a running server.
// Usage: node scripts/a11y-check.mjs [baseUrl]   (needs `playwright` installed, see docs)
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { chromium } from "playwright";

const base = process.argv[2] ?? "http://localhost:3001";
const axeSource = readFileSync(createRequire(import.meta.url).resolve("axe-core/axe.min.js"), "utf8");

const browser = await chromium.launch();
let failed = false;

async function check(page, name) {
  await page.evaluate(axeSource);
  const result = await page.evaluate(() => globalThis.axe.run(document, { runOnly: ["wcag2a", "wcag2aa", "wcag21aa", "best-practice"] }));
  for (const v of result.violations) {
    failed = true;
    console.log(`[${name}] ${v.id} (${v.impact}): ${v.help}`);
    for (const n of v.nodes.slice(0, 3)) console.log(`    ${n.target.join(" ")}`);
  }
  console.log(`[${name}] ${result.violations.length} violations`);
}

for (const scheme of ["light", "dark"]) {
  const page = await browser.newPage({ colorScheme: scheme });
  await page.goto(base);
  const id = await page.evaluate(async () => {
    const r = await fetch("/api/projects/from-starter", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name: `a11y ${Date.now()}` }) });
    return (await r.json()).id;
  });
  await page.goto(base);
  await page.waitForSelector("text=Projects");
  await check(page, `projects/${scheme}`);
  await page.goto(`${base}/#/project/${id}`);
  await page.waitForSelector(".gcanvas__host");
  await page.waitForTimeout(1500);
  await check(page, `editor/${scheme}`);
  await page.keyboard.press("?");
  await page.waitForSelector("dialog[open]");
  await check(page, `shortcuts/${scheme}`);
  await page.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
