import { describe, expect, it } from "vitest";
import type { Variant } from "../shared/model.js";
import { fontFaceSnippet, previewFile, usageSnippet, type ExportedFile } from "./exportGuide.js";

const variants = [
  { style: "regular", familyName: "My Font", styleName: "Regular" },
  { style: "boldItalic", familyName: "My Font", styleName: "Bold Italic" },
] as Variant[];

const files: ExportedFile[] = [
  { variant: 0, format: "ttf", file: "My-Font-Regular.ttf", url: "/a" },
  { variant: 0, format: "woff2", file: "My-Font-Regular.woff2", url: "/b" },
  { variant: 1, format: "otf", file: "My-Font-BoldItalic.otf", url: "/c" },
];

describe("export guide snippets", () => {
  it("lists woff2 before ttf and uses weight/style per variant", () => {
    const css = fontFaceSnippet(variants, files);
    const [regular, bold] = css.split("\n\n");
    expect(regular).toContain('font-family: "My Font";');
    expect(regular.indexOf("My-Font-Regular.woff2")).toBeLessThan(regular.indexOf("My-Font-Regular.ttf"));
    expect(regular).toContain('url("fonts/My-Font-Regular.woff2") format("woff2")');
    expect(regular).toContain("font-weight: 400;");
    expect(regular).toContain("font-style: normal;");
    expect(regular).toContain("font-display: swap;");
    expect(bold).toContain('format("opentype")');
    expect(bold).toContain("font-weight: 700;");
    expect(bold).toContain("font-style: italic;");
  });

  it("builds usage and picks the preview file", () => {
    expect(usageSnippet("My Font")).toContain('font-family: "My Font", system-ui');
    expect(previewFile(files, 0)?.format).toBe("woff2");
    expect(previewFile(files, 1)?.format).toBe("otf");
  });
});
