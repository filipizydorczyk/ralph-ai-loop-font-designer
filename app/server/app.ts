import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { registerExportRoutes } from "./export-routes.js";
import { defaultExportsDir } from "./font-export.js";
import { GoogleFonts } from "./google-fonts.js";
import { registerGoogleRoutes } from "./google-routes.js";
import { registerProjectRoutes } from "./project-routes.js";
import { ProjectStore } from "./project-store.js";

export interface AppOptions {
  staticDir?: string;
  /** SQLite file path; defaults to FONT_DESIGNER_DB or /data/projects.db. */
  dbPath?: string;
  store?: ProjectStore;
  googleFonts?: GoogleFonts;
  /** Defaults to FONT_DESIGNER_EXPORTS or <data dir>/exports. */
  exportsDir?: string;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultStaticDir = path.resolve(here, "../../dist");

export async function buildApp(options: AppOptions = {}) {
  // Full projects (all glyph outlines) are PUT as one JSON document.
  const app = Fastify({ logger: false, bodyLimit: 100 * 1024 * 1024 });
  const staticDir = options.staticDir ?? defaultStaticDir;
  const store = options.store ?? new ProjectStore(options.dbPath);
  app.addHook("onClose", async () => store.close());
  registerProjectRoutes(app, store);
  registerGoogleRoutes(app, store, options.googleFonts ?? new GoogleFonts());
  registerExportRoutes(app, store, options.exportsDir ?? defaultExportsDir());

  app.get("/api/health", async () => ({ status: "ok" }));

  if (existsSync(staticDir)) {
    await app.register(fastifyStatic, { root: staticDir });
    app.setNotFoundHandler((req, reply) => {
      if (req.url.startsWith("/api/")) {
        return reply.code(404).send({ error: "Not found" });
      }
      return reply.sendFile("index.html");
    });
  }

  return app;
}
