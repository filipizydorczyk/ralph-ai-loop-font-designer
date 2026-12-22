import { describe, expect, it } from "vitest";
import { canRedo, canUndo, type Command, emptyHistory, push, redo, snapshotCommand, undo } from "./history";

const add = (n: number): Command<number> => ({ label: `+${n}`, redo: (s) => s + n, undo: (s) => s - n });

describe("history", () => {
  it("starts empty", () => {
    const h = emptyHistory<number>();
    expect(canUndo(h)).toBe(false);
    expect(canRedo(h)).toBe(false);
    expect(undo(h, 5).state).toBe(5);
    expect(redo(h, 5).state).toBe(5);
  });

  it("undoes and redoes in order", () => {
    let h = push(push(emptyHistory<number>(), add(2)), add(3));
    const s0 = 5;
    const u1 = undo(h, s0);
    expect(u1.state).toBe(2);
    const u2 = undo(u1.history, u1.state);
    expect(u2.state).toBe(0);
    expect(canUndo(u2.history)).toBe(false);
    const r1 = redo(u2.history, u2.state);
    expect(r1.state).toBe(2);
    h = redo(r1.history, r1.state).history;
    expect(canRedo(h)).toBe(false);
    expect(canUndo(h)).toBe(true);
  });

  it("drops the redo branch when pushing after undo", () => {
    const h = push(emptyHistory<number>(), add(2));
    const u = undo(h, 2);
    expect(canRedo(u.history)).toBe(true);
    const h2 = push(u.history, add(7));
    expect(canRedo(h2)).toBe(false);
    expect(h2.past.map((c) => c.label)).toEqual(["+7"]);
  });

  it("treats a multi-glyph edit as one step", () => {
    const before = { a: 1, b: 1, c: 1 };
    const after = { a: 2, b: 2, c: 2 };
    const h = push(emptyHistory<typeof before>(), snapshotCommand("apply to 3 glyphs", before, after));
    expect(h.past).toHaveLength(1);
    expect(undo(h, after).state).toEqual(before);
  });
});
