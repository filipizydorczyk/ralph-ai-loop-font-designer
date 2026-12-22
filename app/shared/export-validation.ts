import type { Glyph, Project, Variant } from "./model.js";

export type IssueSeverity = "blocker" | "warning";

export type IssueRule =
  | "notdef"
  | "space"
  | "unicode-invalid"
  | "unicode-duplicate"
  | "open-contour"
  | "empty-glyph"
  | "advance-width"
  | "family-name"
  | "style-name"
  | "license"
  | "copyright";

export interface ExportIssue {
  rule: IssueRule;
  severity: IssueSeverity;
  message: string;
  hint: string;
  /** Glyph the issue refers to; the UI links to it. */
  glyph?: string;
}

const SPACE = 0x20;
const MAX_UNICODE = 0x10ffff;

function isWhitespace(unicode: number | null): boolean {
  if (unicode === null) return false;
  // Control characters and spaces legitimately have no outline.
  return unicode <= SPACE || (unicode >= 0x7f && unicode <= 0xa0) || unicode === 0x3000 || (unicode >= 0x2000 && unicode <= 0x200f);
}

function hex(u: number): string {
  return `U+${u.toString(16).toUpperCase().padStart(4, "0")}`;
}

function glyphChecks(glyph: Glyph, out: ExportIssue[]): void {
  if (!Number.isFinite(glyph.advanceWidth) || glyph.advanceWidth < 0) {
    out.push({
      rule: "advance-width",
      severity: "blocker",
      glyph: glyph.name,
      message: `Glyph "${glyph.name}" has a negative or invalid advance width (${glyph.advanceWidth}).`,
      hint: "Open the Spacing panel and set the advance width to 0 or more.",
    });
  }
  if (glyph.contours.some((c) => !c.closed)) {
    out.push({
      rule: "open-contour",
      severity: "blocker",
      glyph: glyph.name,
      message: `Glyph "${glyph.name}" has an open contour.`,
      hint: "Fonts need closed outlines. Delete the stray open contour or redraw it as a closed shape.",
    });
  }
  const hasOutline = glyph.contours.some((c) => c.points.length > 0);
  if (!hasOutline && glyph.unicode !== null && !isWhitespace(glyph.unicode)) {
    out.push({
      rule: "empty-glyph",
      severity: "blocker",
      glyph: glyph.name,
      message: `Glyph "${glyph.name}" (${hex(glyph.unicode)}) has no outline but is not a space character.`,
      hint: "Draw an outline for it, or remove its unicode mapping if it is meant to be blank.",
    });
  }
}

/** Validates one variant for export; blockers must be fixed, warnings are advisory. */
export function validateVariant(variant: Variant, project: Pick<Project, "license" | "copyright">): ExportIssue[] {
  const out: ExportIssue[] = [];
  const glyphs = variant.glyphs;

  if (!glyphs.some((g) => g.name === ".notdef")) {
    out.push({
      rule: "notdef",
      severity: "blocker",
      message: "The font has no .notdef glyph.",
      hint: "Add a glyph named .notdef (the box shown for missing characters), e.g. by starting from the bundled font.",
    });
  }
  if (!glyphs.some((g) => g.unicode === SPACE)) {
    out.push({
      rule: "space",
      severity: "blocker",
      message: "The font has no space glyph (U+0020).",
      hint: "Add a glyph mapped to U+0020 with a positive advance width and no outline.",
    });
  }

  const seen = new Map<number, string>();
  for (const g of glyphs) {
    if (g.unicode !== null) {
      if (!Number.isInteger(g.unicode) || g.unicode < 0 || g.unicode > MAX_UNICODE) {
        out.push({
          rule: "unicode-invalid",
          severity: "blocker",
          glyph: g.name,
          message: `Glyph "${g.name}" has an invalid unicode value (${g.unicode}).`,
          hint: "Use a code point between U+0000 and U+10FFFF, or clear the unicode mapping.",
        });
      } else {
        const first = seen.get(g.unicode);
        if (first !== undefined) {
          out.push({
            rule: "unicode-duplicate",
            severity: "blocker",
            glyph: g.name,
            message: `Glyph "${g.name}" and "${first}" both map to ${hex(g.unicode)}.`,
            hint: "Each character may be mapped by one glyph only. Clear the unicode on one of them.",
          });
        } else {
          seen.set(g.unicode, g.name);
        }
      }
    }
    glyphChecks(g, out);
  }

  if (!variant.familyName.trim()) {
    out.push({
      rule: "family-name",
      severity: "blocker",
      message: "The font family name is empty.",
      hint: "Give the variant a family name before exporting.",
    });
  }
  if (!variant.styleName.trim()) {
    out.push({
      rule: "style-name",
      severity: "blocker",
      message: "The style name is empty.",
      hint: "Set a style name (for example Regular or Bold) with Rename / style in the Variants panel.",
    });
  }
  if (!project.license.name.trim()) {
    out.push({
      rule: "license",
      severity: "warning",
      message: "No license is recorded for this font.",
      hint: "Add the license in the Source and license panel; check it allows redistribution.",
    });
  }
  if (!project.copyright?.trim()) {
    out.push({
      rule: "copyright",
      severity: "warning",
      message: "No copyright notice is set.",
      hint: "Add a copyright line in the Source and license panel.",
    });
  }
  return out;
}

export function hasBlockers(issues: ExportIssue[]): boolean {
  return issues.some((i) => i.severity === "blocker");
}
