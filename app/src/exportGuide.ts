import type { Variant } from "../shared/model.js";
import { styleFlags } from "../shared/variants.js";

export interface ExportedFile {
  variant: number;
  format: "ttf" | "otf" | "woff2";
  file: string;
  url: string;
}

const FORMAT_ORDER = ["woff2", "ttf", "otf"] as const;
const CSS_FORMAT: Record<string, string> = { woff2: "woff2", ttf: "truetype", otf: "opentype" };

const quote = (s: string) => `"${s.replace(/["\\]/g, "\\$&")}"`;

/** Sources of one variant, woff2 first, then ttf/otf fallbacks. */
export function fontFaceSrc(files: ExportedFile[], prefix = ""): string {
  const sorted = [...files].sort((a, b) => FORMAT_ORDER.indexOf(a.format) - FORMAT_ORDER.indexOf(b.format));
  return sorted
    .map((f) => `url(${quote(prefix + f.file)}) format(${quote(CSS_FORMAT[f.format])})`)
    .join(",\n       ");
}

/** CSS @font-face rules, one per exported variant, using the exported filenames. */
export function fontFaceSnippet(variants: Variant[], files: ExportedFile[], pathPrefix = "fonts/"): string {
  const indexes = [...new Set(files.map((f) => f.variant))].sort((a, b) => a - b);
  return indexes
    .map((i) => {
      const v = variants[i];
      if (!v) return "";
      const { bold, italic, weightClass } = styleFlags(v.style);
      return [
        "@font-face {",
        `  font-family: ${quote(v.familyName)};`,
        `  src: ${fontFaceSrc(
          files.filter((f) => f.variant === i),
          pathPrefix,
        )};`,
        `  font-weight: ${bold ? 700 : weightClass};`,
        `  font-style: ${italic ? "italic" : "normal"};`,
        "  font-display: swap;",
        "}",
      ].join("\n");
    })
    .filter(Boolean)
    .join("\n\n");
}

export function usageSnippet(familyName: string): string {
  return `body {\n  font-family: ${quote(familyName)}, system-ui, sans-serif;\n}`;
}

/** Best file the browser preview can load (woff2, then ttf, then otf). */
export function previewFile(files: ExportedFile[], variant: number): ExportedFile | undefined {
  return FORMAT_ORDER.map((f) => files.find((x) => x.variant === variant && x.format === f)).find(Boolean);
}
