"use client";

import { useEffect, useState } from "react";

import {
  disableBudgetOutboxOptIn,
  enableBudgetOutboxOptIn,
} from "@/lib/captain/budget/budget-outbox-shared";

export function useBudgetOutboxEnabled(): boolean {
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch("/api/deployment/runtime");
        if (!res.ok) return;
        const data = (await res.json()) as {
          runtime?: { mode?: string };
        };
        if (cancelled) return;
        if (data.runtime?.mode === "sovereign") {
          enableBudgetOutboxOptIn();
          setEnabled(true);
          return;
        }
        if (data.runtime?.mode) {
          disableBudgetOutboxOptIn();
          setEnabled(false);
        }
      } catch {
        if (!cancelled) setEnabled(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return enabled;
}
