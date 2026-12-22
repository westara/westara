"use client";

import { useTranslations } from "next-intl";
import {
  createContext,
  type ReactNode,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
} from "react";

import {
  pushCommand,
  redoCommand,
  type UndoCommand,
  type UndoStackState,
  undoCommand,
} from "@/lib/captain/core/undo-stack-shared";
import { captainToast } from "@/lib/captain/toast/captain-toast";

const EMPTY_STACK: UndoStackState = { past: [], future: [] };

export type UndoToastMode = "saved" | "undid" | "redid";

export type UndoStackContextValue = {
  push: (cmd: Omit<UndoCommand, "at">) => void;
  undo: () => Promise<void>;
  redo: () => Promise<void>;
  canUndo: boolean;
  canRedo: boolean;
  lastLabel: string | null;
  toastMode: UndoToastMode;
  toastVisible: boolean;
  /** Bumps on every show so the toast host re-mounts / resets Sonner duration. */
  toastEpoch: number;
  dismissToast: () => void;
};

const UndoStackContext = createContext<UndoStackContextValue | null>(null);

/**
 * Undo toast visibility is owned by Sonner duration + onDismiss/onAutoClose.
 * Provider only tracks which label/mode is active — no parallel setTimeout.
 */
export function UndoStackProvider({ children }: { children: ReactNode }) {
  const t = useTranslations("common.undo");
  const [stack, setStack] = useState<UndoStackState>(EMPTY_STACK);
  const [lastLabel, setLastLabel] = useState<string | null>(null);
  const [toastMode, setToastMode] = useState<UndoToastMode>("saved");
  const [toastVisible, setToastVisible] = useState(false);
  const [toastEpoch, setToastEpoch] = useState(0);
  const stackRef = useRef(stack);
  /** Prevents double ⌘Z / concurrent undo+redo from applying the same command twice. */
  const mutatingRef = useRef(false);

  useEffect(() => {
    stackRef.current = stack;
  }, [stack]);

  const showToast = useCallback((label: string, mode: UndoToastMode) => {
    setLastLabel(label);
    setToastMode(mode);
    setToastVisible(true);
    setToastEpoch((n) => n + 1);
  }, []);

  const dismissToast = useCallback(() => {
    setToastVisible(false);
  }, []);

  const push = useCallback(
    (cmd: Omit<UndoCommand, "at">) => {
      setStack((s) => pushCommand(s, cmd));
      showToast(cmd.label, "saved");
    },
    [showToast],
  );

  const undo = useCallback(async () => {
    if (mutatingRef.current) return;
    if (stackRef.current.past.length === 0) return;
    mutatingRef.current = true;
    try {
      const { state, command } = await undoCommand(stackRef.current);
      if (!command) return;
      setStack(state);
      showToast(command.label, "undid");
    } catch (err) {
      // Stack not advanced when undo() throws — surface failure calmly.
      captainToast.error(t("undoFailed"), {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      mutatingRef.current = false;
    }
  }, [showToast, t]);

  const redo = useCallback(async () => {
    if (mutatingRef.current) return;
    if (stackRef.current.future.length === 0) return;
    mutatingRef.current = true;
    try {
      const { state, command } = await redoCommand(stackRef.current);
      if (!command) return;
      setStack(state);
      showToast(command.label, "redid");
    } catch (err) {
      captainToast.error(t("redoFailed"), {
        description: err instanceof Error ? err.message : undefined,
      });
    } finally {
      mutatingRef.current = false;
    }
  }, [showToast, t]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      const mod = event.metaKey || event.ctrlKey;
      if (!mod || event.altKey) return;
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.isContentEditable ||
          target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT")
      ) {
        return;
      }
      if (event.key === "z" && !event.shiftKey) {
        event.preventDefault();
        void undo();
      }
      if ((event.key === "z" && event.shiftKey) || event.key === "y") {
        event.preventDefault();
        void redo();
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo]);

  const value: UndoStackContextValue = {
    push,
    undo,
    redo,
    canUndo: stack.past.length > 0,
    canRedo: stack.future.length > 0,
    lastLabel,
    toastMode,
    toastVisible,
    toastEpoch,
    dismissToast,
  };

  return (
    <UndoStackContext.Provider value={value}>
      {children}
    </UndoStackContext.Provider>
  );
}

export function useUndoStack(): UndoStackContextValue {
  const ctx = useContext(UndoStackContext);
  if (!ctx) {
    throw new Error("useUndoStack must be used within UndoStackProvider");
  }
  return ctx;
}
