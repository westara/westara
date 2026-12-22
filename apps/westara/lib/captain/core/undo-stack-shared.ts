export type UndoCommand<TPayload = unknown> = {
  id: string;
  label: string;
  payload: TPayload;
  undo: () => Promise<void> | void;
  redo: () => Promise<void> | void;
  at: number;
};

export type UndoStackState = {
  past: UndoCommand[];
  future: UndoCommand[];
};

export const UNDO_STACK_MAX_DEPTH = 50;

export function pushCommand(
  state: UndoStackState,
  cmd: Omit<UndoCommand, "at">,
): UndoStackState {
  const entry: UndoCommand = { ...cmd, at: Date.now() };
  return {
    past: [...state.past, entry].slice(-UNDO_STACK_MAX_DEPTH),
    future: [],
  };
}

export async function undoCommand(
  state: UndoStackState,
): Promise<{ state: UndoStackState; command: UndoCommand | null }> {
  const command = state.past.at(-1) ?? null;
  if (!command) return { state, command: null };
  await command.undo();
  return {
    state: {
      past: state.past.slice(0, -1),
      future: [command, ...state.future],
    },
    command,
  };
}

export async function redoCommand(
  state: UndoStackState,
): Promise<{ state: UndoStackState; command: UndoCommand | null }> {
  const command = state.future[0] ?? null;
  if (!command) return { state, command: null };
  await command.redo();
  return {
    state: {
      past: [...state.past, command],
      future: state.future.slice(1),
    },
    command,
  };
}
