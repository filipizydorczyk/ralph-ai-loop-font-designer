import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";
import { GoogleFonts } from "./google-fonts.js";
import { ProjectStore } from "./project-store.js";

const ttf = readFileSync(path.resolve(import.meta.dirname, "assets/IBMPlexMono-Regular.ttf"));

function mockFetch(calls: string[], offline = false): typeof fetch {
  return (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    if (offline) throw new TypeError("fetch failed");
    if (url.includes("metadata/fonts")) {
      return new Response(
        ")]}'\n" +
          JSON.stringify({
            familyMetadataList: [
              { family: "Roboto Mono", category: "MONOSPACE", designer: "Christian Robertson", license: "Apache" },
              { family: "Lato", category: "SANS_SERIF", designer: "Lukasz Dziedzic", license: "OFL" },
            ],
          }),
      );
    }
    if (url.includes("fonts.googleapis.com/css")) {
      return new Response("@font-face { src: url(https://fonts.gstatic.com/s/x/a.ttf) format('truetype'); }");
    }
    if (url.includes("fonts.gstatic.com")) return new Response(new Uint8Array(ttf));
    return new Response("nope", { status: 404 });
  }) as typeof fetch;
}

async function setup(offline = false) {
  const calls: string[] = [];
  const cacheDir = mkdtempSync(path.join(tmpdir(), "gf-"));
  const googleFonts = new GoogleFonts({ apiKey: "", cacheDir, fetchImpl: mockFetch(calls, offline) });
  const app = await buildApp({ staticDir: "/nonexistent", store: new ProjectStore(":memory:"), googleFonts });
  return { app, calls, cacheDir };
}

describe("Google Fonts API", () => {
  it("lists and searches fonts with designer and license, caching on disk", async () => {
    const { app, calls, cacheDir } = await setup();
    const res = await app.inject({ url: "/api/google-fonts?q=mono" });
    expect(res.json().fonts).toEqual([
      expect.objectContaining({ family: "Roboto Mono", designer: "Christian Robertson", license: "Apache License 2.0" }),
    ]);
    // A new instance reads the disk cache instead of the network.
    const again = new GoogleFonts({ apiKey: "", cacheDir, fetchImpl: mockFetch(calls, true) });
    expect((await again.search("lato"))[0].license).toBe("SIL Open Font License 1.1");
    expect(calls).toHaveLength(1);
  });

  it("creates a project from a selected font", async () => {
    const { app } = await setup();
    const res = await app.inject({ method: "POST", url: "/api/projects/from-google", payload: { family: "Lato" } });
    expect(res.statusCode).toBe(201);
    const project = res.json();
    expect(project.name).toBe("Lato");
    expect(project.source.kind).toBe("google-fonts");
    expect(project.variants[0].glyphs.length).toBeGreaterThan(60);
  });

  it("reports unknown families and offline failures clearly", async () => {
    const { app } = await setup();
    const missing = await app.inject({ method: "POST", url: "/api/projects/from-google", payload: { family: "Nope" } });
    expect(missing.statusCode).toBe(404);
    const offline = await setup(true);
    const res = await offline.app.inject({ url: "/api/google-fonts" });
    expect(res.statusCode).toBe(503);
    expect(res.json().error).toMatch(/could not be reached/);
    const starter = await offline.app.inject({ method: "POST", url: "/api/projects/from-starter", payload: {} });
    expect(starter.statusCode).toBe(201);
  });
});
