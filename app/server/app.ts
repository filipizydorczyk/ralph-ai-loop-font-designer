import fastifyStatic from "@fastify/static";
import Fastify from "fastify";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export interface AppOptions {
  staticDir?: string;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const defaultStaticDir = path.resolve(here, "../../dist");

export async function buildApp(options: AppOptions = {}) {
  const app = Fastify({ logger: false });
  const staticDir = options.staticDir ?? defaultStaticDir;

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
