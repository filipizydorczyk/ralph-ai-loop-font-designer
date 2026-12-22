import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";
import { ProjectStore, type ProjectInput } from "./project-store.js";

const body = (name = "My Font") => ({
  name,
  source: { kind: "bundled", name: "IBM Plex Mono" },
  license: { name: "OFL" },
  variants: [{ style: "regular", familyName: name, styleName: "Regular", metrics: {}, glyphs: [] }],
});

async function setup() {
  const store = new ProjectStore(":memory:");
  const app = await buildApp({ staticDir: "/nonexistent", store });
  return { app, store };
}

describe("project API", () => {
  it("creates a project from the starter font", async () => {
    const { app } = await setup();
    const res = await app.inject({ method: "POST", url: "/api/projects/from-starter", payload: { name: "Starter" } });
    expect(res.statusCode).toBe(201);
    const project = res.json();
    expect(project.name).toBe("Starter");
    expect(project.source.kind).toBe("bundled");
    expect(project.variants[0].glyphs.length).toBeGreaterThan(60);
  });

  it("creates, lists and gets projects", async () => {
    const { app } = await setup();
    const created = await app.inject({ method: "POST", url: "/api/projects", payload: body() });
    expect(created.statusCode).toBe(201);
    const project = created.json();
    expect(project.revision).toBe(1);
    const list = await app.inject({ method: "GET", url: "/api/projects" });
    expect(list.json()).toHaveLength(1);
    expect(list.json()[0]).not.toHaveProperty("variants");
    const got = await app.inject({ method: "GET", url: `/api/projects/${project.id}` });
    expect(got.json().variants).toHaveLength(1);
    expect((await app.inject({ method: "GET", url: "/api/projects/nope" })).statusCode).toBe(404);
  });

  it("rejects invalid input", async () => {
    const { app } = await setup();
    const res = await app.inject({ method: "POST", url: "/api/projects", payload: { name: "" } });
    expect(res.statusCode).toBe(400);
  });

  it("saves with revision increment and rejects stale revisions", async () => {
    const { app } = await setup();
    const p = (await app.inject({ method: "POST", url: "/api/projects", payload: body() })).json();
    const ok = await app.inject({
      method: "PUT",
      url: `/api/projects/${p.id}`,
      payload: { ...body("Renamed in save"), revision: 1 },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json().revision).toBe(2);
    const stale = await app.inject({
      method: "PUT",
      url: `/api/projects/${p.id}`,
      payload: { ...body("Late"), revision: 1 },
    });
    expect(stale.statusCode).toBe(409);
    expect(stale.json()).toMatchObject({ code: "stale_revision", currentRevision: 2 });
    const noRev = await app.inject({ method: "PUT", url: `/api/projects/${p.id}`, payload: body() });
    expect(noRev.statusCode).toBe(400);
    const current = (await app.inject({ method: "GET", url: `/api/projects/${p.id}` })).json();
    expect(current.name).toBe("Renamed in save");
  });

  it("renames, duplicates and deletes", async () => {
    const { app } = await setup();
    const p = (await app.inject({ method: "POST", url: "/api/projects", payload: body() })).json();
    const renamed = await app.inject({
      method: "PATCH",
      url: `/api/projects/${p.id}`,
      payload: { name: "New name", revision: 1 },
    });
    expect(renamed.json()).toMatchObject({ name: "New name", revision: 2 });
    const staleRename = await app.inject({
      method: "PATCH",
      url: `/api/projects/${p.id}`,
      payload: { name: "x", revision: 1 },
    });
    expect(staleRename.statusCode).toBe(409);
    const dup = await app.inject({ method: "POST", url: `/api/projects/${p.id}/duplicate` });
    expect(dup.statusCode).toBe(201);
    expect(dup.json().id).not.toBe(p.id);
    expect(dup.json().name).toBe("New name copy");
    expect(dup.json().revision).toBe(1);
    expect((await app.inject({ method: "DELETE", url: `/api/projects/${p.id}` })).statusCode).toBe(204);
    expect((await app.inject({ method: "DELETE", url: `/api/projects/${p.id}` })).statusCode).toBe(404);
    expect((await app.inject({ method: "GET", url: "/api/projects" })).json()).toHaveLength(1);
  });

  it("stores starter license info and updates copyright/license metadata", async () => {
    const { app } = await setup();
    const p = (await app.inject({ method: "POST", url: "/api/projects/from-starter", payload: {} })).json();
    expect(p.copyright).toContain("IBM");
    expect(p.license.text).toContain("SIL OPEN FONT LICENSE");
    const res = await app.inject({
      method: "PATCH",
      url: `/api/projects/${p.id}`,
      payload: { revision: 1, copyright: "(c) Me", license: { name: "", url: "https://example.com/l" } },
    });
    expect(res.statusCode).toBe(200);
    expect(res.json()).toMatchObject({ revision: 2, copyright: "(c) Me", license: { name: "" } });
    expect(res.json().variants).toHaveLength(1);
    const bad = await app.inject({
      method: "PATCH",
      url: `/api/projects/${p.id}`,
      payload: { revision: 2, license: { name: "x", url: "javascript:alert(1)" } },
    });
    expect(bad.statusCode).toBe(400);
  });

  it("leaves the previous version intact when a save fails mid-transaction", async () => {
    const { app, store } = await setup();
    const p = (await app.inject({ method: "POST", url: "/api/projects", payload: body() })).json();
    store.db.exec(
      "CREATE TRIGGER fail_save BEFORE UPDATE ON projects WHEN NEW.name = 'BOOM' BEGIN SELECT RAISE(ABORT, 'disk full'); END",
    );
    const res = await app.inject({
      method: "PUT",
      url: `/api/projects/${p.id}`,
      payload: { ...body("BOOM"), revision: 1 },
    });
    expect(res.statusCode).toBe(500);
    const current = (await app.inject({ method: "GET", url: `/api/projects/${p.id}` })).json();
    expect(current).toMatchObject({ name: "My Font", revision: 1 });
  });

  it("persists across store restarts using a file path", () => {
    const file = path.join(mkdtempSync(path.join(tmpdir(), "fd-db-")), "nested", "projects.db");
    const a = new ProjectStore(file);
    const created = a.create(body() as unknown as ProjectInput);
    a.close();
    const b = new ProjectStore(file);
    expect(b.get(created.id).name).toBe("My Font");
    b.close();
  });
});
