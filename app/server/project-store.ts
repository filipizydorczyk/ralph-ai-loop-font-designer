import { randomUUID } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import type { LicenseMetadata, Project, SourceMetadata, Variant } from "../shared/model.js";

export interface ProjectRecord extends Project {
  revision: number;
}

export interface ProjectSummary {
  id: string;
  name: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  source: SourceMetadata;
}

export interface ProjectInput {
  name: string;
  source: SourceMetadata;
  license: LicenseMetadata;
  variants: Variant[];
  copyright?: string;
}

export interface MetadataInput {
  name?: string;
  copyright: string;
  license: LicenseMetadata;
}

function packData(input: ProjectInput): string {
  return JSON.stringify({
    source: input.source,
    license: input.license,
    copyright: input.copyright,
    variants: input.variants,
  });
}

export class StaleRevisionError extends Error {
  constructor(
    public readonly currentRevision: number,
    public readonly providedRevision: number,
  ) {
    super(
      `Stale revision: save was based on revision ${providedRevision} but the project is at revision ${currentRevision}. Reload the project and try again.`,
    );
  }
}

export class NotFoundError extends Error {
  constructor(id: string) {
    super(`Project ${id} not found`);
  }
}

interface Row {
  id: string;
  name: string;
  revision: number;
  created_at: string;
  updated_at: string;
  data: string;
}

/** Default DB location: `/data/projects.db`, overridable with FONT_DESIGNER_DB. */
export function defaultDbPath(): string {
  return process.env.FONT_DESIGNER_DB ?? "/data/projects.db";
}

export class ProjectStore {
  readonly db: DatabaseSync;

  constructor(dbPath: string = defaultDbPath()) {
    if (dbPath !== ":memory:") mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS projects (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        revision INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL,
        data TEXT NOT NULL
      )
    `);
  }

  close(): void {
    this.db.close();
  }

  private transaction<T>(fn: () => T): T {
    this.db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      this.db.exec("COMMIT");
      return result;
    } catch (err) {
      this.db.exec("ROLLBACK");
      throw err;
    }
  }

  private toRecord(row: Row): ProjectRecord {
    const data = JSON.parse(row.data) as ProjectInput;
    return {
      id: row.id,
      name: row.name,
      revision: row.revision,
      createdAt: row.created_at,
      updatedAt: row.updated_at,
      source: data.source,
      license: data.license,
      copyright: data.copyright ?? "",
      variants: data.variants,
    };
  }

  private getRow(id: string): Row {
    const row = this.db.prepare("SELECT * FROM projects WHERE id = ?").get(id) as Row | undefined;
    if (!row) throw new NotFoundError(id);
    return row;
  }

  private insert(name: string, input: ProjectInput): ProjectRecord {
    const now = new Date().toISOString();
    const id = randomUUID();
    const data = packData(input);
    this.db
      .prepare("INSERT INTO projects (id, name, revision, created_at, updated_at, data) VALUES (?, ?, 1, ?, ?, ?)")
      .run(id, name, now, now, data);
    return this.toRecord(this.getRow(id));
  }

  create(input: ProjectInput): ProjectRecord {
    return this.transaction(() => this.insert(input.name, input));
  }

  list(): ProjectSummary[] {
    const rows = this.db
      .prepare("SELECT id, name, revision, created_at, updated_at, data FROM projects ORDER BY updated_at DESC")
      .all() as unknown as Row[];
    return rows.map((r) => ({
      id: r.id,
      name: r.name,
      revision: r.revision,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
      source: (JSON.parse(r.data) as ProjectInput).source,
    }));
  }

  get(id: string): ProjectRecord {
    return this.toRecord(this.getRow(id));
  }

  /** Atomically saves; `revision` must equal the stored revision. */
  save(id: string, revision: number, input: ProjectInput): ProjectRecord {
    return this.transaction(() => {
      const row = this.getRow(id);
      if (row.revision !== revision) throw new StaleRevisionError(row.revision, revision);
      const data = packData(input);
      this.db
        .prepare("UPDATE projects SET name = ?, data = ?, revision = revision + 1, updated_at = ? WHERE id = ?")
        .run(input.name, data, new Date().toISOString(), id);
      return this.toRecord(this.getRow(id));
    });
  }

  rename(id: string, revision: number, name: string): ProjectRecord {
    return this.transaction(() => {
      const row = this.getRow(id);
      if (row.revision !== revision) throw new StaleRevisionError(row.revision, revision);
      this.db
        .prepare("UPDATE projects SET name = ?, revision = revision + 1, updated_at = ? WHERE id = ?")
        .run(name, new Date().toISOString(), id);
      return this.toRecord(this.getRow(id));
    });
  }

  /** Updates name (optional), copyright and license; bumps the revision. */
  updateMetadata(id: string, revision: number, input: MetadataInput): ProjectRecord {
    return this.transaction(() => {
      const row = this.getRow(id);
      if (row.revision !== revision) throw new StaleRevisionError(row.revision, revision);
      const current = this.toRecord(row);
      const data = packData({ ...current, copyright: input.copyright, license: input.license });
      this.db
        .prepare("UPDATE projects SET name = ?, data = ?, revision = revision + 1, updated_at = ? WHERE id = ?")
        .run(input.name ?? row.name, data, new Date().toISOString(), id);
      return this.toRecord(this.getRow(id));
    });
  }

  duplicate(id: string): ProjectRecord {
    return this.transaction(() => {
      const source = this.toRecord(this.getRow(id));
      return this.insert(`${source.name} copy`, source);
    });
  }

  delete(id: string): void {
    this.transaction(() => {
      this.getRow(id);
      this.db.prepare("DELETE FROM projects WHERE id = ?").run(id);
    });
  }
}
