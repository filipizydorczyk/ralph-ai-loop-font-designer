import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parse } from "../shared/opentype.js";
import type { Variant } from "../shared/model.js";
import { fontToVariant } from "../shared/opentype-convert.js";

export const STARTER_FONT_FILE = "IBMPlexMono-Regular.ttf";

export const STARTER_FONT_INFO = {
  name: "IBM Plex Mono Regular",
  source: "https://github.com/google/fonts/tree/main/ofl/ibmplexmono",
  license: "SIL Open Font License 1.1",
};

// Resolves from both server/ (tsx, vitest) and dist-server/server/ (build).
const assetPaths = [
  new URL("./assets/", import.meta.url),
  new URL("../../server/assets/", import.meta.url),
];

async function readAsset(name: string): Promise<Buffer> {
  for (const dir of assetPaths) {
    try {
      return await readFile(fileURLToPath(new URL(name, dir)));
    } catch {
      // try next location
    }
  }
  throw new Error(`Bundled asset not found: ${name}`);
}

export const STARTER_COPYRIGHT = 'Copyright © 2017 IBM Corp. with Reserved Font Name "Plex"';

export async function loadStarterLicenseText(): Promise<string> {
  return (await readAsset("OFL.txt")).toString("utf8");
}

export async function loadStarterVariant(): Promise<Variant> {
  const file = await readAsset(STARTER_FONT_FILE);
  const buffer = file.buffer.slice(
    file.byteOffset,
    file.byteOffset + file.byteLength,
  ) as ArrayBuffer;
  return fontToVariant(parse(buffer));
}
