import type { FastifyInstance } from "fastify";
import {
  EXPORT_FORMATS,
  ExportError,
  FORMAT_MIME,
  exportProject,
  readExport,
  type ExportFormat,
} from "./font-export.js";
import { NotFoundError, type ProjectStore } from "./project-store.js";

export function registerExportRoutes(app: FastifyInstance, store: ProjectStore, exportsDir: string) {
  // Exports the last SAVED version of the project.
  app.post<{ Params: { id: string } }>("/api/projects/:id/exports", async (req, reply) => {
    const body = (typeof req.body === "object" && req.body ? req.body : {}) as {
      formats?: unknown;
      variants?: unknown;
    };
    const formats = body.formats;
    if (
      !Array.isArray(formats) ||
      formats.length === 0 ||
      !formats.every((f) => EXPORT_FORMATS.includes(f as ExportFormat))
    ) {
      return reply.code(400).send({ error: `\`formats\` must be a non-empty list of: ${EXPORT_FORMATS.join(", ")}` });
    }
    let variants: number[] | undefined;
    if (body.variants !== undefined) {
      if (!Array.isArray(body.variants) || !body.variants.every((v) => Number.isInteger(v) && v >= 0)) {
        return reply.code(400).send({ error: "`variants` must be a list of variant indexes" });
      }
      variants = body.variants as number[];
    }
    try {
      const project = store.get(req.params.id);
      const result = await exportProject(
        project,
        { formats: [...new Set(formats as ExportFormat[])], variants },
        exportsDir,
      );
      return reply.code(201).send({
        exportId: result.exportId,
        files: result.files.map((f) => ({
          ...f,
          url: `/api/projects/${project.id}/exports/${result.exportId}/${encodeURIComponent(f.file)}`,
        })),
      });
    } catch (err) {
      if (err instanceof NotFoundError) return reply.code(404).send({ error: err.message });
      if (err instanceof ExportError) return reply.code(err.status).send({ error: err.message, code: err.code });
      console.error(err);
      return reply.code(500).send({ error: "Could not export the font; nothing was changed." });
    }
  });

  app.get<{ Params: { id: string; exportId: string; file: string } }>(
    "/api/projects/:id/exports/:exportId/:file",
    async (req, reply) => {
      const { id, exportId, file } = req.params;
      const data = await readExport(exportsDir, id, exportId, file);
      if (!data) return reply.code(404).send({ error: "Export file not found" });
      const format = file.split(".").pop() as ExportFormat;
      return reply
        .header("content-type", FORMAT_MIME[format] ?? "application/octet-stream")
        .header("content-disposition", `attachment; filename="${file}"`)
        .send(data);
    },
  );
}
