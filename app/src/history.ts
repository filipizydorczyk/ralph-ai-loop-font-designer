/** A reversible edit. A command may touch many glyphs; it is still one undo step. */
export interface Command<T> {
  label: string;
  redo(state: T): T;
  undo(state: T): T;
}

/** Command that swaps whole states; used when a tool hands back a new project. */
export function snapshotCommand<T>(label: string, before: T, after: T): Command<T> {
  return { label, redo: () => after, undo: () => before };
}

export interface History<T> {
  past: readonly Command<T>[];
  future: readonly Command<T>[];
}

export const emptyHistory = <T>(): History<T> => ({ past: [], future: [] });

export const canUndo = <T>(h: History<T>) => h.past.length > 0;
export const canRedo = <T>(h: History<T>) => h.future.length > 0;

/** Pushing a new command drops the redo branch. */
export function push<T>(h: History<T>, cmd: Command<T>): History<T> {
  return { past: [...h.past, cmd], future: [] };
}

export function undo<T>(h: History<T>, state: T): { history: History<T>; state: T } {
  const cmd = h.past[h.past.length - 1];
  if (!cmd) return { history: h, state };
  return { history: { past: h.past.slice(0, -1), future: [cmd, ...h.future] }, state: cmd.undo(state) };
}

export function redo<T>(h: History<T>, state: T): { history: History<T>; state: T } {
  const cmd = h.future[0];
  if (!cmd) return { history: h, state };
  return { history: { past: [...h.past, cmd], future: h.future.slice(1) }, state: cmd.redo(state) };
}
