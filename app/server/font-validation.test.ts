import { readFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import {
  FontValidationError,
  parseUploadedFont,
} from "./font-validation.js";

const ttf = new Uint8Array(
  readFileSync(new URL("./assets/IBMPlexMono-Regular.ttf", import.meta.url)),
);

function toWoff(sfnt: Uint8Array): Uint8Array {
  const view = new DataView(sfnt.buffer, sfnt.byteOffset, sfnt.byteLength);
  const count = view.getUint16(4);
  const tables = [];
  for (let i = 0; i < count; i++) {
    const rec = 12 + i * 16;
    const offset = view.getUint32(rec + 8);
    const length = view.getUint32(rec + 12);
    const raw = sfnt.subarray(offset, offset + length);
    const packed = deflateSync(raw);
    const compressed = packed.length < length ? packed : raw;
    tables.push({
      tag: sfnt.subarray(rec, rec + 4),
      checksum: view.getUint32(rec + 4),
      length,
      data: compressed,
    });
  }
  let offset = 44 + count * 20;
  const out = new Uint8Array(
    offset +
      tables.reduce((sum, t) => sum + Math.ceil(t.data.length / 4) * 4, 0),
  );
  const dv = new DataView(out.buffer);
  out.set([0x77, 0x4f, 0x46, 0x46]);
  dv.setUint32(4, view.getUint32(0));
  dv.setUint32(8, out.length);
  dv.setUint16(12, count);
  tables.forEach((t, i) => {
    const rec = 44 + i * 20;
    out.set(t.tag, rec);
    dv.setUint32(rec + 4, offset);
    dv.setUint32(rec + 8, t.data.length);
    dv.setUint32(rec + 12, t.length);
    dv.setUint32(rec + 16, t.checksum);
    out.set(t.data, offset);
    offset += Math.ceil(t.data.length / 4) * 4;
  });
  return out;
}

function expectError(fn: () => unknown, code: string, status: number) {
  try {
    fn();
  } catch (e) {
    expect(e).toBeInstanceOf(FontValidationError);
    expect((e as FontValidationError).code).toBe(code);
    expect((e as FontValidationError).status).toBe(status);
    expect((e as Error).message.length).toBeGreaterThan(10);
    return;
  }
  throw new Error("expected FontValidationError");
}

describe("parseUploadedFont", () => {
  it("accepts a valid TTF", () => {
    const { format, variant } = parseUploadedFont(ttf);
    expect(format).toBe("ttf");
    expect(variant.glyphs.length).toBeGreaterThan(50);
  });

  it("accepts a valid WOFF", () => {
    const { format, variant } = parseUploadedFont(toWoff(ttf));
    expect(format).toBe("woff");
    expect(variant.glyphs.length).toBeGreaterThan(50);
  });

  it("rejects truncated files", () => {
    expectError(() => parseUploadedFont(ttf.slice(0, 8)), "invalid_format", 400);
    expectError(() => parseUploadedFont(ttf.slice(0, 200)), "invalid_format", 400);
    expectError(
      () => parseUploadedFont(ttf.slice(0, Math.floor(ttf.length / 2))),
      "parse_failed",
      422,
    );
  });

  it("rejects wrong file types and empty files", () => {
    const text = new TextEncoder().encode("<html>not a font at all</html>");
    expectError(() => parseUploadedFont(text), "invalid_format", 400);
    expectError(() => parseUploadedFont(new Uint8Array(0)), "empty", 400);
  });

  it("rejects oversize files", () => {
    expectError(() => parseUploadedFont(ttf, 1000), "too_large", 413);
  });

  it("reports unsupported formats clearly", () => {
    const ttc = new Uint8Array(64);
    ttc.set([0x74, 0x74, 0x63, 0x66]);
    expectError(() => parseUploadedFont(ttc), "unsupported", 415);

    const woff2 = new Uint8Array(64);
    woff2.set([0x77, 0x4f, 0x46, 0x32]);
    expectError(() => parseUploadedFont(woff2), "unsupported", 415);

    const variable = ttf.slice();
    variable.set([0x66, 0x76, 0x61, 0x72], 12); // rename first table to fvar
    expectError(() => parseUploadedFont(variable), "unsupported", 415);
  });
});
