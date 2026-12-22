import { Font as EditorFont, woff2 } from "fonteditor-core";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import type { Project, Variant } from "../shared/model.js";
import { variantToFont } from "../shared/opentype-convert.js";
import { hasBlockers, validateVariant } from "../shared/export-validation.js";

/**
 * opentype.js writes CFF-based OpenType only; TTF (glyf) and WOFF2 are produced
 * by converting that output with fonteditor-core (cubic curves become quadratics).
 */
export const EXPORT_FORMATS = ["ttf", "otf", "woff2"] as const;
export type ExportFormat = (typeof EXPORT_FORMATS)[number];

export const FORMAT_MIME: Record<ExportFormat, string> = {
  ttf: "font/ttf",
  otf: "font/otf",
  woff2: "font/woff2",
};

export class ExportError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly code: string,
  ) {
    super(message);
  }
}

export interface ExportedFile {
  variant: number;
  format: ExportFormat;
  file: string;
  size: number;
}

export function defaultExportsDir(): string {
  if (process.env.FONT_DESIGNER_EXPORTS) return process.env.FONT_DESIGNER_EXPORTS;
  const db = process.env.FONT_DESIGNER_DB;
  return db && db !== ":memory:" ? path.join(path.dirname(db), "exports") : "/data/exports";
}

let woff2Ready: Promise<unknown> | null = null;
function initWoff2(): Promise<unknown> {
  woff2Ready ??= woff2.init();
  return woff2Ready;
}

/** Build the OpenType font for a variant with family/style/copyright/license names filled in. */
export function buildOtf(project: Project, variant: Variant): ArrayBuffer {
  const license = project.license;
  const licenseText = [license.name, license.text?.trim().split(/\r?\n\s*\r?\n/)[0]]
    .filter(Boolean)
    .join(": ");
  return variantToFont(variant, {
    copyright: project.copyright?.trim() || undefined,
    license: licenseText ? licenseText.slice(0, 1000) : undefined,
    licenseURL: license.url || undefined,
  }).toArrayBuffer();
}

export async function convertFont(otf: ArrayBuffer, format: ExportFormat): Promise<Buffer> {
  if (format === "otf") return Buffer.from(otf);
  if (format === "woff2") await initWoff2();
  const font = EditorFont.create(Buffer.from(otf), { type: "otf" });
  const out = font.write({ type: format }) as ArrayBuffer | Buffer;
  return Buffer.from(out as ArrayBuffer);
}

export function safeFileName(text: string): string {
  const cleaned = text.replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^-+|-+$/g, "");
  return cleaned || "font";
}

export interface ExportRequest {
  /** Variant indexes; defaults to all variants. */
  variants?: number[];
  formats: ExportFormat[];
}

export async function exportProject(
  project: Project,
  request: ExportRequest,
  exportsDir: string,
): Promise<{ exportId: string; files: ExportedFile[] }> {
  const indexes = request.variants ?? project.variants.map((_, i) => i);
  if (indexes.length === 0) throw new ExportError("The project has no variants to export.", 400, "no_variants");
  for (const i of indexes) {
    const variant = project.variants[i];
    if (!variant) throw new ExportError(`Variant ${i} does not exist.`, 400, "bad_variant");
    if (hasBlockers(validateVariant(variant, project))) {
      throw new ExportError(
        `Variant "${variant.styleName}" has blocking problems. Fix them in the Export panel first.`,
        422,
        "blocked",
      );
    }
  }

  const exportId = randomUUID();
  const dir = path.join(exportsDir, project.id, exportId);
  await mkdir(dir, { recursive: true });
  const files: ExportedFile[] = [];
  for (const i of indexes) {
    const variant = project.variants[i];
    const otf = buildOtf(project, variant);
    for (const format of request.formats) {
      const data = await convertFont(otf, format);
      const file = `${safeFileName(`${variant.familyName}-${variant.styleName}`)}.${format}`;
      await writeFile(path.join(dir, file), data);
      files.push({ variant: i, format, file, size: data.length });
    }
  }
  return { exportId, files };
}

export async function readExport(
  exportsDir: string,
  projectId: string,
  exportId: string,
  file: string,
): Promise<Buffer | null> {
  // IDs and file names come from URLs: only accept plain names to block path traversal.
  const plain = /^[A-Za-z0-9._-]+$/;
  if (![projectId, exportId, file].every((s) => plain.test(s) && s !== "." && s !== "..")) return null;
  try {
    return await readFile(path.join(exportsDir, projectId, exportId, file));
  } catch {
    return null;
  }
}
