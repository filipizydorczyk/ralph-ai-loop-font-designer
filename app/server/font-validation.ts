import { parse } from "../shared/opentype.js";
import type { Variant } from "../shared/model.js";
import { fontToVariant } from "../shared/opentype-convert.js";

export const DEFAULT_MAX_FONT_BYTES = 10 * 1024 * 1024;

export type FontFormat = "ttf" | "otf" | "woff";

export class FontValidationError extends Error {
  constructor(
    readonly code:
      | "too_large"
      | "empty"
      | "invalid_format"
      | "unsupported"
      | "parse_failed",
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "FontValidationError";
  }
}

/** Upload limit in bytes; configurable with FONT_MAX_UPLOAD_BYTES. */
export function getMaxFontBytes(): number {
  const value = Number(process.env.FONT_MAX_UPLOAD_BYTES);
  return Number.isFinite(value) && value > 0 ? value : DEFAULT_MAX_FONT_BYTES;
}

// Tables that mean the font cannot be edited faithfully with outline tools.
const UNSUPPORTED_TABLES: Record<string, string> = {
  fvar: "variable fonts (with variation axes)",
  COLR: "color fonts",
  CBDT: "color bitmap fonts",
  sbix: "color bitmap fonts",
  SVG: "color (SVG) fonts",
};

function tag(view: DataView, offset: number): string {
  return String.fromCharCode(
    view.getUint8(offset),
    view.getUint8(offset + 1),
    view.getUint8(offset + 2),
    view.getUint8(offset + 3),
  );
}

/** Identifies the format from magic bytes, throwing for unsupported or unknown files. */
export function detectFontFormat(bytes: Uint8Array): FontFormat {
  if (bytes.byteLength < 12) {
    throw new FontValidationError(
      "invalid_format",
      "The file is too small to be a font.",
      400,
    );
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const magic = tag(view, 0);
  if (magic === "ttcf") {
    throw new FontValidationError(
      "unsupported",
      "Unsupported font: TrueType collections (.ttc) are not supported. Extract a single font first.",
      415,
    );
  }
  if (magic === "wOF2") {
    throw new FontValidationError(
      "unsupported",
      "Unsupported font: WOFF2 files cannot be imported. Use a TTF, OTF or WOFF file.",
      415,
    );
  }
  if (magic === "wOFF") return "woff";
  if (magic === "OTTO") return "otf";
  if (magic === "true" || view.getUint32(0) === 0x00010000) return "ttf";
  throw new FontValidationError(
    "invalid_format",
    "This file is not a valid TTF, OTF or WOFF font.",
    400,
  );
}

function listTables(bytes: Uint8Array, format: FontFormat): string[] {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = view.getUint16(format === "woff" ? 12 : 4);
  const start = format === "woff" ? 44 : 12;
  const size = format === "woff" ? 20 : 16;
  if (count === 0 || start + count * size > bytes.byteLength) {
    throw new FontValidationError(
      "invalid_format",
      "The font file is truncated or corrupted.",
      400,
    );
  }
  const tables: string[] = [];
  for (let i = 0; i < count; i++) tables.push(tag(view, start + i * size));
  return tables;
}

/**
 * Validates an uploaded font and converts it to the internal Variant model.
 * Never throws anything other than FontValidationError.
 */
export function parseUploadedFont(
  input: ArrayBuffer | Uint8Array,
  maxBytes: number = getMaxFontBytes(),
): { format: FontFormat; variant: Variant } {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (bytes.byteLength === 0) {
    throw new FontValidationError("empty", "The uploaded file is empty.", 400);
  }
  if (bytes.byteLength > maxBytes) {
    throw new FontValidationError(
      "too_large",
      `The file is too large. The maximum size is ${Math.floor(maxBytes / 1024)} KB.`,
      413,
    );
  }
  const format = detectFontFormat(bytes);
  for (const table of listTables(bytes, format)) {
    const kind = UNSUPPORTED_TABLES[table];
    if (kind) {
      throw new FontValidationError(
        "unsupported",
        `Unsupported font: ${kind} are not supported.`,
        415,
      );
    }
  }
  try {
    const copy = bytes.slice().buffer as ArrayBuffer;
    return { format, variant: fontToVariant(parse(copy)) };
  } catch {
    throw new FontValidationError(
      "parse_failed",
      "The font file could not be read. It may be corrupted.",
      422,
    );
  }
}
