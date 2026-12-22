"use client";

import { Undo2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import {
  CASH_UNDO_TOAST_MS,
  createPausableCountdown,
} from "@/lib/captain/budget/budget-cash-split-s3-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

type CashUndoToastProps = {
  id: string | number;
  /** Muted lead, same role as the app undo prefix ("Aufgeteilt ·"). */
  prefix: string;
  /** The fact on the row, usually the booked amount. */
  label: string;
  undoLabel: string;
  onUndo: () => Promise<void> | void;
};

/**
 * D5: undo toast that stays 10 s and pauses while hovered or focused
 * (keyboard users get the same time as mouse users). Visual is the shared
 * undo strip, not a second card.
 */
function CashUndoToast({
  id,
  prefix,
  label,
  undoLabel,
  onUndo,
}: CashUndoToastProps) {
  const timer = useRef<ReturnType<typeof createPausableCountdown> | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    timer.current = createPausableCountdown({
      ms: CASH_UNDO_TOAST_MS,
      onDone: () => toast.dismiss(id),
    });
    return () => timer.current?.cancel();
  }, [id]);
  return (
    <div
      role="status"
      aria-live="polite"
      data-cash-undo-toast
      className="captain-undo-toast-inner"
      onMouseEnter={() => timer.current?.pause("hover")}
      onMouseLeave={() => timer.current?.resume("hover")}
      onFocus={() => timer.current?.pause("focus")}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) {
          timer.current?.resume("focus");
        }
      }}
    >
      <p className="captain-undo-toast-label">
        {/* Own line above the change, so the "·" joiner goes. */}
        <span className="captain-undo-toast-label-prefix">
          {prefix.replace(/\s*·\s*$/, "")}
        </span>
        <span className="tabular-nums">{label}</span>
      </p>
      <div className="captain-undo-toast-actions">
        <button
          type="button"
          disabled={busy}
          className="captain-undo-toast-btn captain-touch"
          aria-label={undoLabel}
          onClick={async () => {
            setBusy(true);
            timer.current?.cancel();
            try {
              await onUndo();
            } finally {
              toast.dismiss(id);
            }
          }}
        >
          <Undo2 className="size-3.5 shrink-0" aria-hidden />
          <span>{undoLabel}</span>
        </button>
      </div>
    </div>
  );
}

export function showCashUndoToast(input: Omit<CashUndoToastProps, "id">) {
  return toast.custom((id) => <CashUndoToast id={id} {...input} />, {
    // The countdown above dismisses it; sonner's own timer must not.
    duration: Number.POSITIVE_INFINITY,
    closeButton: false,
    className: "cn-toast captain-toast cn-toast--undo captain-toast--undo",
    unstyled: false,
  });
}
