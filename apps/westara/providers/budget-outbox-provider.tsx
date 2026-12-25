"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  enableBudgetOutboxOptIn,
  isBudgetOutboxOptedIn,
} from "@/lib/captain/budget/budget-outbox-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { useOptionalDeploymentRuntime } from "@/providers/deployment-provider";

type BudgetOutboxProviderProps = {
  userId?: string | null;
  children: React.ReactNode;
};

/** Flushes queued budget writes when back online (sovereign + opt-in SaaS). */
export function BudgetOutboxProvider({
  userId = null,
  children,
}: BudgetOutboxProviderProps) {
  const t = useTranslations("budget.outbox");
  const runtime = useOptionalDeploymentRuntime();
  const isSovereignMode = runtime?.mode === "sovereign";
  const [optedIn] = useState(() => isBudgetOutboxOptedIn());
  const enabled = isSovereignMode || optedIn;

  useEffect(() => {
    if (isSovereignMode) {
      enableBudgetOutboxOptIn();
    }
  }, [isSovereignMode]);

  useEffect(() => {
    if (!enabled || !userId) return;

    let cancelled = false;
    async function sync() {
      if (!navigator.onLine) return;
      const { flushBudgetOutbox, setBudgetOutboxOwner } = await import(
        "@/lib/captain/budget/budget-outbox-client"
      );
      if (cancelled) return;
      setBudgetOutboxOwner(userId as string);
      const flushed = await flushBudgetOutbox();
      if (!cancelled && flushed > 0) {
        toast.success(t("syncedToast", { count: flushed }));
      }
    }

    void sync();
    window.addEventListener("online", sync);
    return () => {
      cancelled = true;
      window.removeEventListener("online", sync);
    };
  }, [enabled, userId, t]);

  return children;
}
