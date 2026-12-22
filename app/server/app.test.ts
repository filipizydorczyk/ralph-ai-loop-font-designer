import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";

describe("server", () => {
  it("returns ok from /api/health", async () => {
    const app = await buildApp({ staticDir: "/nonexistent", dbPath: ":memory:" });
    const res = await app.inject({ method: "GET", url: "/api/health" });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toEqual({ status: "ok" });
  });

  it("serves the built frontend and keeps unknown /api paths as 404 JSON", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "fd-static-"));
    writeFileSync(path.join(dir, "index.html"), "<!doctype html><title>fd</title>");
    const app = await buildApp({ staticDir: dir, dbPath: ":memory:" });
    const page = await app.inject({ method: "GET", url: "/" });
    expect(page.body).toContain("<title>fd</title>");
    const missing = await app.inject({ method: "GET", url: "/api/nope" });
    expect(missing.statusCode).toBe(404);
    expect(missing.json()).toEqual({ error: "Not found" });
  });
});
