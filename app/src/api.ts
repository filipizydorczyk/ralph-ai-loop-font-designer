import type { Variant } from "../shared/model.js";

export interface ProjectSummary {
  id: string;
  name: string;
  revision: number;
  createdAt: string;
  updatedAt: string;
  source: { kind: string; name: string; url?: string };
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      ...init,
      headers: init?.body ? { "content-type": "application/json" } : undefined,
    });
  } catch {
    throw new Error("Cannot reach the server. Check that it is running and try again.");
  }
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? `Request failed (${res.status})`);
  }
  return res.status === 204 ? (undefined as T) : ((await res.json()) as T);
}

export interface ProjectDetail extends ProjectSummary {
  license: { name: string; url?: string; text?: string };
  copyright?: string;
  variants: Variant[];
}

export const getProject = (id: string) => request<ProjectDetail>(`/api/projects/${id}`);

export const saveProject = (project: ProjectDetail) =>
  request<ProjectDetail>(`/api/projects/${project.id}`, {
    method: "PUT",
    body: JSON.stringify(project),
  });

export const updateMetadata = (
  id: string,
  revision: number,
  meta: { copyright: string; license: { name: string; url?: string; text?: string } },
) =>
  request<ProjectDetail>(`/api/projects/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ revision, ...meta }),
  });

export const listProjects = () => request<ProjectSummary[]>("/api/projects");

export const createStarterProject = (name: string) =>
  request<ProjectSummary>("/api/projects/from-starter", {
    method: "POST",
    body: JSON.stringify({ name }),
  });

export const renameProject = (id: string, revision: number, name: string) =>
  request<ProjectSummary>(`/api/projects/${id}`, {
    method: "PATCH",
    body: JSON.stringify({ revision, name }),
  });

export const duplicateProject = (id: string) =>
  request<ProjectSummary>(`/api/projects/${id}/duplicate`, { method: "POST" });

export const deleteProject = (id: string) =>
  request<void>(`/api/projects/${id}`, { method: "DELETE" });

export interface GoogleFont {
  family: string;
  category?: string;
  designer?: string;
  license?: string;
}

export const searchGoogleFonts = (q: string) =>
  request<{ fonts: GoogleFont[] }>(`/api/google-fonts?q=${encodeURIComponent(q)}`).then((r) => r.fonts);

export const createGoogleProject = (name: string, family: string) =>
  request<ProjectSummary>("/api/projects/from-google", {
    method: "POST",
    body: JSON.stringify({ name, family }),
  });

export type ExportFormat = "ttf" | "otf" | "woff2";

export interface ExportResult {
  exportId: string;
  files: { variant: number; format: ExportFormat; file: string; size: number; url: string }[];
}

export const exportProject = (id: string, formats: ExportFormat[], variants?: number[]) =>
  request<ExportResult>(`/api/projects/${id}/exports`, {
    method: "POST",
    body: JSON.stringify({ formats, variants }),
  });
