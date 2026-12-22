// End-to-end acceptance test. Usage: npm run build; npm run test:e2e
// Starts the built server on a temp database and drives the app with Playwright (Chromium).
// First run on a machine: npx playwright install chromium
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import assert from "node:assert/strict";
import { chromium } from "playwright";

const port = Number(process.env.E2E_PORT ?? 3111);
const base = `http://localhost:${port}`;
const dir = mkdtempSync(join(tmpdir(), "font-designer-e2e-"));
const server = spawn(process.execPath, ["dist-server/server/index.js"], {
  env: {
    ...process.env,
    PORT: String(port),
    FONT_DESIGNER_DB: join(dir, "projects.db"),
    FONT_DESIGNER_EXPORTS: join(dir, "exports"),
    FONT_DESIGNER_CACHE: join(dir, "cache"),
  },
  stdio: "ignore",
});

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(`${base}/api/health`)).ok) return;
    } catch {
      /* not up yet */
    }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error("server did not start");
}

const step = (name) => console.log(`- ${name}`);
let browser;
try {
  await waitForServer();
  browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1400, height: 900 } });

  // Offline: any request that leaves localhost is blocked and recorded.
  const external = [];
  await page.route("**/*", (route) => {
    const url = new URL(route.request().url());
    if (url.hostname === "localhost" || url.protocol === "data:" || url.protocol === "blob:") return route.continue();
    external.push(url.href);
    return route.abort();
  });
  page.on("dialog", (d) => d.accept());

  const glyphBtn = (name) => page.locator(`.editor__glyphs button[title^="${name} "], .editor__glyphs button[title="${name}"]`).first();
  const inspector = (label) => page.locator(`.editor__inspector section[aria-label="${label}"]`);
  const getProject = async (id) => (await page.request.get(`${base}/api/projects/${id}`)).json();
  const glyphOf = (project, name) => project.variants[0].glyphs.find((g) => g.name === name);

  step("create project from the starter font (offline)");
  await page.goto(base);
  await page.getByRole("button", { name: "New project" }).first().click();
  await page.getByLabel("Project name").fill("E2E Font");
  await page.getByRole("button", { name: "Create project" }).click();
  await page.waitForSelector(".gcanvas__host");
  const id = new URL(page.url()).hash.split("/").pop();
  assert.ok(id, "project id in URL");
  const original = await getProject(id);
  const origA = JSON.stringify(glyphOf(original, "A"));
  const origB = JSON.stringify(glyphOf(original, "B"));
  const origC = JSON.stringify(glyphOf(original, "C"));

  step("edit one glyph");
  await glyphBtn("A").click();
  await inspector("Transform").getByLabel("Offset X (units)").fill("30");
  await inspector("Transform").getByRole("button", { name: "Apply" }).click();
  await page.waitForSelector('.editor__glyphs button[aria-label^="A A"][aria-label*="edited"]');
  assert.ok((await page.locator('button[aria-label^="B B"][aria-label*="edited"]').count()) === 0, "B untouched");

  step("apply an edit to multiple glyphs");
  await glyphBtn("B").click();
  await glyphBtn("C").click({ modifiers: ["Control"] });
  await inspector("Transform").getByLabel("Offset Y (units)").fill("40");
  await inspector("Transform").getByRole("button", { name: "Apply" }).click();
  await page.waitForSelector('button[aria-label^="B B"][aria-label*="edited"]');
  await page.waitForSelector('button[aria-label^="C C"][aria-label*="edited"]');

  step("save and reload");
  await page.getByRole("button", { name: "Save", exact: true }).click();
  await page.locator(".save-state--saved").waitFor();
  const saved = await getProject(id);
  assert.notEqual(JSON.stringify(glyphOf(saved, "A")), origA, "A persisted");
  assert.notEqual(JSON.stringify(glyphOf(saved, "B")), origB, "B persisted");
  assert.notEqual(JSON.stringify(glyphOf(saved, "C")), origC, "C persisted");
  await page.reload();
  await page.waitForSelector(".gcanvas__host");
  assert.equal(await page.locator(".editor__name").textContent(), "E2E Font");
  assert.notEqual(JSON.stringify(glyphOf(await getProject(id), "A")), origA, "A still edited after reload");

  step("export TTF");
  await page.getByRole("button", { name: "Export font" }).click();
  const link = page.locator('ul[aria-label="Exported files"] a[download$=".ttf"]');
  await link.waitFor();
  const bytes = await (await page.request.get(new URL(await link.getAttribute("href"), base).href)).body();
  assert.ok(bytes.length > 1000, "TTF has content");
  assert.equal(bytes.readUInt32BE(0), 0x00010000, "TTF magic");

  step("rename");
  await page.goto(base);
  await page.getByRole("button", { name: "Rename E2E Font" }).click();
  await page.getByLabel("New name for E2E Font").fill("E2E Renamed");
  await page.keyboard.press("Enter");
  await page.getByRole("link", { name: "E2E Renamed" }).waitFor();
  assert.equal((await getProject(id)).name, "E2E Renamed");

  step("delete with confirmation");
  await page.getByRole("button", { name: "Delete E2E Renamed" }).click();
  await page.getByRole("dialog").waitFor();
  await page.getByRole("button", { name: "Cancel" }).click();
  await page.getByRole("link", { name: "E2E Renamed" }).waitFor();
  await page.getByRole("button", { name: "Delete E2E Renamed" }).click();
  await page.getByRole("button", { name: "Delete project" }).click();
  await page.getByRole("link", { name: "E2E Renamed" }).waitFor({ state: "detached" });
  assert.equal((await page.request.get(`${base}/api/projects/${id}`)).status(), 404);

  assert.deepEqual(external, [], "no requests left localhost");
  console.log("E2E passed");
} catch (err) {
  console.error(err);
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.kill();
  await new Promise((r) => setTimeout(r, 300));
  rmSync(dir, { recursive: true, force: true });
}
