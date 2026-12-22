import type { FastifyInstance, FastifyReply } from "fastify";
import {
  NotFoundError,
  StaleRevisionError,
  type ProjectInput,
  type ProjectStore,
} from "./project-store.js";
import { loadStarterVariant, STARTER_FONT_INFO } from "./starter-font.js";

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === "object" && v !== null && !Array.isArray(v);
}

function parseName(v: unknown): string | null {
  return typeof v === "string" && v.trim().length > 0 && v.length <= 200 ? v.trim() : null;
}

function parseInput(body: unknown): ProjectInput | string {
  if (!isObject(body)) return "Request body must be a JSON object";
  const name = parseName(body.name);
  if (!name) return "`name` must be a non-empty string (max 200 chars)";
  if (!isObject(body.source) || typeof body.source.name !== "string") return "`source` is required";
  if (!isObject(body.license) || typeof body.license.name !== "string") return "`license` is required";
  if (!Array.isArray(body.variants)) return "`variants` must be an array";
  return {
    name,
    source: body.source as unknown as ProjectInput["source"],
    license: body.license as unknown as ProjectInput["license"],
    variants: body.variants as ProjectInput["variants"],
  };
}

function parseRevision(body: unknown): number | null {
  if (isObject(body) && Number.isInteger(body.revision) && (body.revision as number) >= 1) {
    return body.revision as number;
  }
  return null;
}

function handleError(err: unknown, reply: FastifyReply) {
  if (err instanceof NotFoundError) return reply.code(404).send({ error: err.message });
  if (err instanceof StaleRevisionError) {
    return reply.code(409).send({
      error: err.message,
      code: "stale_revision",
      currentRevision: err.currentRevision,
    });
  }
  return reply.code(500).send({ error: "Could not complete the request; nothing was changed." });
}

export function registerProjectRoutes(app: FastifyInstance, store: ProjectStore) {
  type IdParams = { Params: { id: string } };

  app.get("/api/projects", async () => store.list());

  app.post("/api/projects", async (req, reply) => {
    const input = parseInput(req.body);
    if (typeof input === "string") return reply.code(400).send({ error: input });
    try {
      return reply.code(201).send(store.create(input));
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.post("/api/projects/from-starter", async (req, reply) => {
    const name = (isObject(req.body) ? parseName(req.body.name) : null) ?? "Untitled project";
    try {
      const variant = await loadStarterVariant();
      return reply.code(201).send(
        store.create({
          name,
          source: { kind: "bundled", name: STARTER_FONT_INFO.name, url: STARTER_FONT_INFO.source },
          license: { name: STARTER_FONT_INFO.license },
          variants: [variant],
        }),
      );
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.get<IdParams>("/api/projects/:id", async (req, reply) => {
    try {
      return store.get(req.params.id);
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.put<IdParams>("/api/projects/:id", async (req, reply) => {
    const revision = parseRevision(req.body);
    if (revision === null) return reply.code(400).send({ error: "`revision` must be a positive integer" });
    const input = parseInput(req.body);
    if (typeof input === "string") return reply.code(400).send({ error: input });
    try {
      return store.save(req.params.id, revision, input);
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.patch<IdParams>("/api/projects/:id", async (req, reply) => {
    const revision = parseRevision(req.body);
    if (revision === null) return reply.code(400).send({ error: "`revision` must be a positive integer" });
    const name = isObject(req.body) ? parseName(req.body.name) : null;
    if (!name) return reply.code(400).send({ error: "`name` must be a non-empty string (max 200 chars)" });
    try {
      return store.rename(req.params.id, revision, name);
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.post<IdParams>("/api/projects/:id/duplicate", async (req, reply) => {
    try {
      return reply.code(201).send(store.duplicate(req.params.id));
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.delete<IdParams>("/api/projects/:id", async (req, reply) => {
    try {
      store.delete(req.params.id);
      return reply.code(204).send();
    } catch (err) {
      return handleError(err, reply);
    }
  });
}
