"use client";

import { Redo2, Undo2, X } from "lucide-react";
import { useEffect, useRef } from "react";

import { useShellCopy } from "@/hooks/use-shell-copy";
import { useUndoStack } from "@/hooks/use-undo-stack";
import { captainToast } from "@/lib/captain/toast/captain-toast";
import {
  CAPTAIN_TOAST_DURATION_MS,
  CAPTAIN_TOAST_ID,
} from "@/lib/captain/toast/captain-toast-shared";

/**
 * Surfaces undo/redo via the shared Sonner stack.
 * Duration / dismiss owned solely by Sonner (no parallel provider timer).
 * Renders nothing in the tree — content mounts inside the toaster portal.
 */
export function UndoToastBar() {
  const shell = useShellCopy();
  const {
    canUndo,
    canRedo,
    lastLabel,
    toastMode,
    toastVisible,
    toastEpoch,
    undo,
    redo,
    dismissToast,
  } = useUndoStack();

  // Stable action refs for toast button handlers (Sonner portal outlives re-renders).
  const undoRef = useRef(undo);
  const redoRef = useRef(redo);
  const dismissRef = useRef(dismissToast);

  useEffect(() => {
    undoRef.current = undo;
    redoRef.current = redo;
    dismissRef.current = dismissToast;
  }, [undo, redo, dismissToast]);

  // Leave captain shell → dismiss orphan undo toast (Toaster lives at layout root).
  useEffect(() => {
    return () => {
      captainToast.dismiss(CAPTAIN_TOAST_ID.undo);
    };
  }, []);

  useEffect(() => {
    if (!toastVisible || !lastLabel) {
      captainToast.dismiss(CAPTAIN_TOAST_ID.undo);
      return;
    }

    const prefix =
      toastMode === "undid"
        ? shell.undo.undidPrefix
        : toastMode === "redid"
          ? shell.undo.redidPrefix
          : shell.undo.savedPrefix;

    // Snapshot at show time — push/undo/redo always bump toastEpoch.
    const undoEnabled = canUndo;
    const redoEnabled = canRedo;

    captainToast.custom(
      (toastId) => (
        <div
          className="captain-undo-toast-inner"
          role="status"
          aria-live="polite"
          data-toast-epoch={toastEpoch}
        >
          <p className="captain-undo-toast-label">
            {/* Own line above the change, so the "·" joiner goes. */}
            <span className="captain-undo-toast-label-prefix">
              {prefix.replace(/\s*·\s*$/, "")}
            </span>
            {lastLabel}
          </p>
          <div className="captain-undo-toast-actions">
            <button
              type="button"
              className="captain-undo-toast-btn captain-touch"
              disabled={!undoEnabled}
              onClick={() => void undoRef.current()}
              aria-label={shell.undo.undoAria}
            >
              <Undo2 className="size-3.5 shrink-0" aria-hidden />
              <span>{shell.undo.undo}</span>
            </button>
            <button
              type="button"
              className="captain-undo-toast-btn captain-undo-toast-btn--ghost captain-touch"
              disabled={!redoEnabled}
              onClick={() => void redoRef.current()}
              aria-label={shell.undo.redoAria}
            >
              <Redo2 className="size-3.5 shrink-0" aria-hidden />
            </button>
            <button
              type="button"
              className="captain-undo-toast-btn captain-undo-toast-btn--ghost captain-touch"
              onClick={() => {
                dismissRef.current();
                captainToast.dismiss(toastId);
              }}
              aria-label={shell.undo.dismissAria}
            >
              <X className="size-3.5 shrink-0" aria-hidden />
            </button>
          </div>
        </div>
      ),
      {
        id: CAPTAIN_TOAST_ID.undo,
        duration: CAPTAIN_TOAST_DURATION_MS.undo,
        closeButton: false,
        className: "cn-toast captain-toast cn-toast--undo captain-toast--undo",
        unstyled: false,
        onDismiss: () => dismissRef.current(),
        onAutoClose: () => dismissRef.current(),
      },
    );
  }, [
    canRedo,
    canUndo,
    lastLabel,
    shell.undo.dismissAria,
    shell.undo.redidPrefix,
    shell.undo.redoAria,
    shell.undo.savedPrefix,
    shell.undo.undidPrefix,
    shell.undo.undo,
    shell.undo.undoAria,
    // Epoch re-fires the toast on each push/undo/redo (resets Sonner duration).
    toastEpoch,
    toastMode,
    toastVisible,
  ]);

  return null;
}
