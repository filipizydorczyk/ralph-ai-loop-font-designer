/** Font-independent project/glyph data model, shared by client and server. */

export interface Vec2 {
  x: number;
  y: number;
}

export type PointKind = "on" | "off";

/**
 * A contour point. `in`/`out` are Bézier control handles stored as absolute
 * coordinates; a missing handle means a straight segment on that side.
 */
export interface Point {
  x: number;
  y: number;
  in?: Vec2;
  out?: Vec2;
}

export interface Contour {
  points: Point[];
  closed: boolean;
}

export interface Glyph {
  /** Unicode code point, or null for unencoded glyphs such as .notdef. */
  unicode: number | null;
  name: string;
  advanceWidth: number;
  contours: Contour[];
}

export interface Metrics {
  unitsPerEm: number;
  ascender: number;
  descender: number;
}

export type VariantStyle = "regular" | "bold" | "italic" | "boldItalic";

export interface Variant {
  style: VariantStyle;
  familyName: string;
  styleName: string;
  metrics: Metrics;
  glyphs: Glyph[];
}

export interface SourceMetadata {
  kind: "bundled" | "google-fonts" | "upload";
  name: string;
  url?: string;
}

export interface LicenseMetadata {
  name: string;
  url?: string;
  text?: string;
}

export interface Project {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
  source: SourceMetadata;
  license: LicenseMetadata;
  /** User-editable copyright line; empty when unknown. */
  copyright?: string;
  variants: Variant[];
}

export function serializeProject(project: Project): string {
  return JSON.stringify(project);
}

export function deserializeProject(json: string): Project {
  const data = JSON.parse(json) as Partial<Project>;
  if (!data || typeof data !== "object" || !Array.isArray(data.variants)) {
    throw new Error("Invalid project data");
  }
  return data as Project;
}
