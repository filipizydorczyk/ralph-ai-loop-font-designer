import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { parse } from "../shared/opentype.js";
import { buildApp } from "./app.js";
import { ProjectStore } from "./project-store.js";

const toAb = (b: Buffer) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer;

async function setup() {
  const store = new ProjectStore(":memory:");
  const exportsDir = mkdtempSync(path.join(tmpdir(), "fd-exports-"));
  const app = await buildApp({ staticDir: "/nonexistent", store, exportsDir });
  const created = await app.inject({ method: "POST", url: "/api/projects/from-starter", payload: { name: "Exp" } });
  return { app, project: created.json(), exportsDir };
}

describe("font export API", () => {
  it("exports TTF/OTF/WOFF2 that re-parse with matching glyph count and advances", async () => {
    const { app, project } = await setup();
    const res = await app.inject({
      method: "POST",
      url: `/api/projects/${project.id}/exports`,
      payload: { formats: ["ttf", "otf", "woff2"] },
    });
    expect(res.statusCode).toBe(201);
    const { files } = res.json() as { files: { format: string; url: string; file: string }[] };
    expect(files.map((f) => f.format)).toEqual(["ttf", "otf", "woff2"]);

    const source = project.variants[0];
    const advances = new Map<number, number>(source.glyphs.map((g: { unicode: number | null; advanceWidth: number }) => [g.unicode, g.advanceWidth]));
    for (const f of files) {
      const dl = await app.inject({ method: "GET", url: f.url });
      expect(dl.statusCode).toBe(200);
      expect(dl.headers["content-disposition"]).toContain(f.file);
      const bytes = dl.rawPayload;
      if (f.format === "woff2") {
        expect(bytes.subarray(0, 4).toString()).toBe("wOF2");
        continue;
      }
      expect(bytes.subarray(0, 4).toString("hex")).toBe(f.format === "ttf" ? "00010000" : "4f54544f");
      const font = parse(toAb(bytes));
      // Exports add a .notdef only when the project lacks one.
      const hasNotdef = source.glyphs.some((g: { name: string }) => g.name === ".notdef");
      expect(font.glyphs.length).toBe(source.glyphs.length + (hasNotdef ? 0 : 1));
      for (const cp of [0x41, 0x61, 0x30]) {
        expect(font.charToGlyph(String.fromCodePoint(cp)).advanceWidth).toBe(advances.get(cp));
      }
      const names = font.names as unknown as Record<string, Record<string, { en?: string }>>;
      const name = (key: string) =>
        [names, names.windows, names.unicode, names.macintosh].map((n) => n?.[key]?.en).find(Boolean);
      expect(name("fontFamily")).toBe(source.familyName);
      expect(name("fontSubfamily")).toBe(source.styleName);
      expect(name("copyright")).toContain("IBM");
      expect(name("license")).toContain("SIL Open Font License");
    }
  });

  it("rejects bad requests, blocked variants and path traversal", async () => {
    const { app, project } = await setup();
    const bad = await app.inject({ method: "POST", url: `/api/projects/${project.id}/exports`, payload: { formats: ["exe"] } });
    expect(bad.statusCode).toBe(400);
    const missing = await app.inject({ method: "POST", url: "/api/projects/nope/exports", payload: { formats: ["ttf"] } });
    expect(missing.statusCode).toBe(404);
    const badVariant = await app.inject({ method: "POST", url: `/api/projects/${project.id}/exports`, payload: { formats: ["ttf"], variants: [5] } });
    expect(badVariant.statusCode).toBe(400);
    const trav = await app.inject({ method: "GET", url: `/api/projects/${project.id}/exports/..%2F..%2Fx/a.ttf` });
    expect(trav.statusCode).toBe(404);

    const blocked = structuredClone(project);
    blocked.variants[0].glyphs = [];
    const put = await app.inject({ method: "PUT", url: `/api/projects/${project.id}`, payload: blocked });
    expect(put.statusCode).toBe(200);
    const res = await app.inject({ method: "POST", url: `/api/projects/${project.id}/exports`, payload: { formats: ["ttf"] } });
    expect(res.statusCode).toBe(422);
  });
});
