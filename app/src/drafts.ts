import type { ProjectDetail } from "./api";

export interface Draft {
  projectId: string;
  baseRevision: number;
  savedAt: number;
  project: ProjectDetail;
}

const DB_NAME = "font-designer";
const STORE = "drafts";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("IndexedDB unavailable"));
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "projectId" });
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = fn(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

// Drafts are best-effort: storage failures must never break editing.
export const saveDraft = (d: Draft) => run("readwrite", (s) => s.put(d)).then(() => undefined, () => undefined);

export const clearDraft = (projectId: string) =>
  run("readwrite", (s) => s.delete(projectId)).then(() => undefined, () => undefined);

export const loadDraft = (projectId: string) =>
  run<Draft | undefined>("readonly", (s) => s.get(projectId)).catch(() => undefined);
