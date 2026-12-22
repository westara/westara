import { describe, expect, it, vi } from "vitest";
import {
  pushCommand,
  redoCommand,
  UNDO_STACK_MAX_DEPTH,
  type UndoStackState,
  undoCommand,
} from "@/lib/captain/core/undo-stack-shared";

describe("undo-stack-shared", () => {
  it("pushes commands and clears future", () => {
    const undo = vi.fn();
    const redo = vi.fn();
    const first = pushCommand(
      {
        past: [],
        future: [{ id: "old", label: "x", payload: null, undo, redo, at: 1 }],
      },
      { id: "a", label: "Add expense", payload: null, undo, redo },
    );
    expect(first.past).toHaveLength(1);
    expect(first.future).toHaveLength(0);
  });

  it("undoes and redoes in order", async () => {
    const undo = vi.fn();
    const redo = vi.fn();
    let state = pushCommand(
      { past: [], future: [] },
      { id: "a", label: "Saved", payload: null, undo, redo },
    );
    const undone = await undoCommand(state);
    expect(undo).toHaveBeenCalledOnce();
    expect(undone.state.past).toHaveLength(0);
    expect(undone.state.future).toHaveLength(1);

    state = undone.state;
    const redone = await redoCommand(state);
    expect(redo).toHaveBeenCalledOnce();
    expect(redone.state.past).toHaveLength(1);
    expect(redone.state.future).toHaveLength(0);
  });

  it("caps stack depth", () => {
    let state: UndoStackState = { past: [], future: [] };
    for (let i = 0; i < UNDO_STACK_MAX_DEPTH + 5; i++) {
      state = pushCommand(state, {
        id: String(i),
        label: `cmd-${i}`,
        payload: null,
        undo: () => undefined,
        redo: () => undefined,
      });
    }
    expect(state.past).toHaveLength(UNDO_STACK_MAX_DEPTH);
    expect(state.past[0]?.id).toBe("5");
  });
});
