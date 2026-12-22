import * as namespace from "opentype.js";

type OpenType = typeof namespace;

// Node resolves opentype.js to its CommonJS build, where named exports are only
// reachable through `default`; bundlers resolve the ESM build with real named exports.
const opentype: OpenType =
  (namespace as unknown as { default?: OpenType }).default ?? namespace;

export const { Font, Glyph, Path, parse } = opentype;

export type Font = namespace.Font;
export type Path = namespace.Path;
export type Glyph = namespace.Glyph;
