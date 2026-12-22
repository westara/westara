"use client";

import { X } from "lucide-react";
import { useSyncExternalStore } from "react";

const DISMISS_KEY = "captain.budget.rules.example-dismissed";

function subscribeDismiss(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

function readDismissed(): boolean {
  try {
    return localStorage.getItem(DISMISS_KEY) === "1";
  } catch {
    return false;
  }
}

type BudgetRulesExampleProps = {
  label: string;
  sentence: string;
  dismissAria: string;
};

/**
 * One real rule, written as a sentence, until the captain dismisses it.
 * Labelled and framed as a tip of the rule list it sits above.
 */
export function BudgetRulesExample({
  label,
  sentence,
  dismissAria,
}: BudgetRulesExampleProps) {
  const dismissed = useSyncExternalStore(
    subscribeDismiss,
    readDismissed,
    () => false,
  );
  if (dismissed) return null;

  return (
    <div
      className="flex items-start gap-2 rounded-lg border border-border/40 py-2.5 pr-1.5 pl-4"
      data-testid="budget-rules-example"
    >
      <div className="min-w-0 flex-1 py-0.5">
        <p className="text-xs font-medium leading-4 text-muted-foreground">
          {label}
        </p>
        <p className="mt-1 text-base leading-6 text-foreground/90 md:text-sm md:leading-5">
          {sentence}
        </p>
      </div>
      <button
        type="button"
        className="captain-touch captain-focus-ring inline-flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground md:size-10"
        aria-label={dismissAria}
        onClick={() => {
          try {
            localStorage.setItem(DISMISS_KEY, "1");
          } catch {
            // private mode — hide for this render via the storage event below
          }
          window.dispatchEvent(
            new StorageEvent("storage", { key: DISMISS_KEY }),
          );
        }}
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
