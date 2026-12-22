import type { FastifyInstance, FastifyReply } from "fastify";
import {
  NotFoundError,
  StaleRevisionError,
  type MetadataInput,
  type ProjectInput,
  type ProjectStore,
} from "./project-store.js";
import {
  loadStarterLicenseText,
  loadStarterVariant,
  STARTER_COPYRIGHT,
  STARTER_FONT_INFO,
} from "./starter-font.js";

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
    copyright: typeof body.copyright === "string" ? body.copyright : undefined,
    variants: body.variants as ProjectInput["variants"],
  };
}

function optionalString(v: unknown, max: number): string | undefined | null {
  if (v === undefined || v === null || v === "") return undefined;
  return typeof v === "string" && v.length <= max ? v.trim() || undefined : null;
}

function parseMetadata(body: Record<string, unknown>): MetadataInput | string {
  const copyright = optionalString(body.copyright, 1000);
  if (copyright === null) return "`copyright` must be a string (max 1000 chars)";
  const lic = isObject(body.license) ? body.license : {};
  const name = optionalString(lic.name, 200);
  const url = optionalString(lic.url, 500);
  const text = optionalString(lic.text, 50000);
  if (name === null || url === null || text === null) return "`license` fields are too long or not strings";
  if (url && !/^https?:\/\//i.test(url)) return "License URL must start with http:// or https://";
  const rename = body.name === undefined ? undefined : parseName(body.name);
  if (rename === null) return "`name` must be a non-empty string (max 200 chars)";
  return { name: rename, copyright: copyright ?? "", license: { name: name ?? "", url, text } };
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
          license: {
            name: STARTER_FONT_INFO.license,
            url: "https://openfontlicense.org",
            text: await loadStarterLicenseText(),
          },
          copyright: STARTER_COPYRIGHT,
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
    const body = isObject(req.body) ? req.body : {};
    const isMetadata = "copyright" in body || "license" in body;
    if (isMetadata) {
      const meta = parseMetadata(body);
      if (typeof meta === "string") return reply.code(400).send({ error: meta });
      try {
        return store.updateMetadata(req.params.id, revision, meta);
      } catch (err) {
        return handleError(err, reply);
      }
    }
    const name = parseName(body.name);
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
