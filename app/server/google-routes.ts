import type { FastifyInstance, FastifyReply } from "fastify";
import { FontValidationError, parseUploadedFont } from "./font-validation.js";
import { GoogleFontsError, googleFontUrl, type GoogleFonts } from "./google-fonts.js";
import type { ProjectStore } from "./project-store.js";

function handleError(err: unknown, reply: FastifyReply) {
  if (err instanceof GoogleFontsError || err instanceof FontValidationError) {
    return reply.code(err.status).send({ error: err.message, code: err.code });
  }
  return reply.code(500).send({ error: "Could not complete the request; nothing was changed." });
}

export function registerGoogleRoutes(app: FastifyInstance, store: ProjectStore, google: GoogleFonts) {
  app.get<{ Querystring: { q?: string } }>("/api/google-fonts", async (req, reply) => {
    try {
      const q = typeof req.query.q === "string" ? req.query.q.slice(0, 100) : "";
      return { fonts: await google.search(q) };
    } catch (err) {
      return handleError(err, reply);
    }
  });

  app.post("/api/projects/from-google", async (req, reply) => {
    const body = (req.body ?? {}) as { family?: unknown; name?: unknown };
    if (typeof body.family !== "string" || !body.family) {
      return reply.code(400).send({ error: "`family` must be a Google Fonts family name" });
    }
    const name =
      typeof body.name === "string" && body.name.trim() && body.name.length <= 200
        ? body.name.trim()
        : body.family;
    try {
      const entry = await google.find(body.family);
      const { variant } = parseUploadedFont(await google.download(entry));
      return reply.code(201).send(
        store.create({
          name,
          source: { kind: "google-fonts", name: entry.family, url: googleFontUrl(entry.family) },
          license: {
            name: entry.license ?? "Open license (see Google Fonts for details)",
            url: googleFontUrl(entry.family),
          },
          variants: [variant],
        }),
      );
    } catch (err) {
      return handleError(err, reply);
    }
  });
}
