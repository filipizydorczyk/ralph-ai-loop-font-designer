import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { getMaxFontBytes } from "./font-validation.js";

export interface GoogleFontEntry {
  family: string;
  category?: string;
  designer?: string;
  license?: string;
  /** Direct file URL for the regular style, when the API provides it. */
  file?: string;
}

export class GoogleFontsError extends Error {
  constructor(
    readonly code: "unavailable" | "not_found" | "bad_font",
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = "GoogleFontsError";
  }
}

export interface GoogleFontsOptions {
  /** Defaults to GOOGLE_FONTS_API_KEY. Without a key the public metadata endpoint is used. */
  apiKey?: string;
  /** Defaults to FONT_DESIGNER_CACHE or <data dir>/cache. */
  cacheDir?: string;
  fetchImpl?: typeof fetch;
  ttlMs?: number;
}

const API_URL = "https://www.googleapis.com/webfonts/v1/webfonts";
const METADATA_URL = "https://fonts.google.com/metadata/fonts";
const CSS_URL = "https://fonts.googleapis.com/css";
const FONT_HOSTS = ["fonts.gstatic.com"];
const TIMEOUT_MS = 10_000;
const LICENSE_NAMES: Record<string, string> = {
  OFL: "SIL Open Font License 1.1",
  Apache: "Apache License 2.0",
  Ufl: "Ubuntu Font License 1.0",
};

function defaultCacheDir(): string {
  if (process.env.FONT_DESIGNER_CACHE) return process.env.FONT_DESIGNER_CACHE;
  const db = process.env.FONT_DESIGNER_DB;
  return db && db !== ":memory:" ? path.join(path.dirname(db), "cache") : "/data/cache";
}

export class GoogleFonts {
  private readonly apiKey: string;
  private readonly cacheDir: string;
  private readonly fetchImpl: typeof fetch;
  private readonly ttlMs: number;
  private memory: GoogleFontEntry[] | null = null;

  constructor(options: GoogleFontsOptions = {}) {
    this.apiKey = options.apiKey ?? process.env.GOOGLE_FONTS_API_KEY ?? "";
    this.cacheDir = options.cacheDir ?? defaultCacheDir();
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.ttlMs = options.ttlMs ?? 24 * 60 * 60 * 1000;
  }

  private cacheFile() {
    return path.join(this.cacheDir, this.apiKey ? "google-fonts-api.json" : "google-fonts-metadata.json");
  }

  private async get(url: string, headers?: Record<string, string>): Promise<Response> {
    try {
      const res = await this.fetchImpl(url, { headers, signal: AbortSignal.timeout(TIMEOUT_MS) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res;
    } catch {
      throw new GoogleFontsError(
        "unavailable",
        "Google Fonts could not be reached. Check your internet connection, or start from the starter font instead.",
        503,
      );
    }
  }

  private async fetchList(): Promise<GoogleFontEntry[]> {
    if (this.apiKey) {
      const res = await this.get(`${API_URL}?key=${encodeURIComponent(this.apiKey)}&sort=popularity`);
      const data = (await res.json()) as {
        items?: { family: string; category?: string; files?: Record<string, string> }[];
      };
      return (data.items ?? []).map((i) => ({
        family: i.family,
        category: i.category,
        file: i.files?.regular ?? Object.values(i.files ?? {})[0],
      }));
    }
    const res = await this.get(METADATA_URL);
    const text = (await res.text()).replace(/^\)\]\}'/, "");
    const data = JSON.parse(text) as {
      familyMetadataList?: { family: string; category?: string; designer?: string; designers?: string[]; license?: string }[];
    };
    return (data.familyMetadataList ?? []).map((i) => ({
      family: i.family,
      category: i.category?.toLowerCase().replace(/_/g, " "),
      designer: i.designers?.join(", ") ?? i.designer,
      license: i.license ? (LICENSE_NAMES[i.license] ?? i.license) : undefined,
    }));
  }

  /** Cached list; falls back to a stale disk cache when the network fails. */
  async list(): Promise<GoogleFontEntry[]> {
    if (this.memory) return this.memory;
    let stale: GoogleFontEntry[] | null = null;
    try {
      const cached = JSON.parse(await readFile(this.cacheFile(), "utf8")) as {
        fetchedAt: number;
        fonts: GoogleFontEntry[];
      };
      stale = cached.fonts;
      if (Date.now() - cached.fetchedAt < this.ttlMs) return (this.memory = cached.fonts);
    } catch {
      // no usable cache yet
    }
    try {
      const fonts = await this.fetchList();
      if (fonts.length === 0) throw new Error("empty");
      await mkdir(this.cacheDir, { recursive: true })
        .then(() => writeFile(this.cacheFile(), JSON.stringify({ fetchedAt: Date.now(), fonts })))
        .catch(() => undefined);
      return (this.memory = fonts);
    } catch (err) {
      if (stale) return stale;
      if (err instanceof GoogleFontsError) throw err;
      throw new GoogleFontsError("unavailable", "Google Fonts returned an unexpected response. Try again later.", 502);
    }
  }

  async search(query: string, limit = 40): Promise<GoogleFontEntry[]> {
    const q = query.trim().toLowerCase();
    const all = await this.list();
    return (q ? all.filter((f) => f.family.toLowerCase().includes(q)) : all).slice(0, limit);
  }

  async find(family: string): Promise<GoogleFontEntry> {
    const entry = (await this.list()).find((f) => f.family === family);
    if (!entry) throw new GoogleFontsError("not_found", `Ã¢â‚¬Å“${family}Ã¢â‚¬Â was not found on Google Fonts.`, 404);
    return entry;
  }

  /** Downloads the regular style file (server-side) for a listed family. */
  async download(entry: GoogleFontEntry): Promise<Uint8Array> {
    let url = entry.file;
    if (!url) {
      // A non-browser user agent makes the CSS endpoint return plain TTF URLs.
      const css = await (
        await this.get(`${CSS_URL}?family=${encodeURIComponent(entry.family)}`, { "user-agent": "font-designer" })
      ).text();
      url = /url\((https:\/\/[^)]+)\)/.exec(css)?.[1];
    }
    if (!url || !FONT_HOSTS.includes(new URL(url).hostname)) {
      throw new GoogleFontsError("unavailable", "Google Fonts did not provide a downloadable file for this family.", 502);
    }
    const res = await this.get(url.replace(/^http:/, "https:"));
    const buffer = new Uint8Array(await res.arrayBuffer());
    if (buffer.byteLength > getMaxFontBytes()) {
      throw new GoogleFontsError("bad_font", "The font file is larger than the allowed size.", 413);
    }
    return buffer;
  }
}

export const googleFontUrl = (family: string) =>
  `https://fonts.google.com/specimen/${encodeURIComponent(family).replace(/%20/g, "+")}`;
