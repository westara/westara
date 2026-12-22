"use client";

import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import {
  flushBudgetOutbox,
  setBudgetOutboxOwner,
} from "@/lib/captain/budget/budget-outbox-client";
import {
  enableBudgetOutboxOptIn,
  isBudgetOutboxOptedIn,
} from "@/lib/captain/budget/budget-outbox-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

type BudgetOutboxProviderProps = {
  children: React.ReactNode;
};

async function shouldEnableOutbox(): Promise<boolean> {
  try {
    const res = await fetch("/api/deployment/runtime");
    if (!res.ok) return false;
    const data = (await res.json()) as {
      runtime?: { mode?: string };
    };
    if (data.runtime?.mode === "sovereign") {
      enableBudgetOutboxOptIn();
      return true;
    }
    return isBudgetOutboxOptedIn();
  } catch {
    return false;
  }
}

/** Flushes queued budget writes when back online (sovereign + opt-in SaaS). */
export function BudgetOutboxProvider({ children }: BudgetOutboxProviderProps) {
  const t = useTranslations("budget.outbox");
  const { data: session } = useSession();
  const userId = session?.user?.id ?? null;
  const [enabled, setEnabled] = useState(() => isBudgetOutboxOptedIn());

  useEffect(() => {
    void shouldEnableOutbox().then((next) => {
      setEnabled((current) => current || next);
    });
  }, []);

  useEffect(() => {
    if (userId) setBudgetOutboxOwner(userId);
  }, [userId]);

  useEffect(() => {
    if (!enabled || !userId) return;

    async function sync() {
      if (!navigator.onLine) return;
      const flushed = await flushBudgetOutbox();
      if (flushed > 0) {
        toast.success(t("syncedToast", { count: flushed }));
      }
    }

    void sync();
    window.addEventListener("online", sync);
    return () => window.removeEventListener("online", sync);
  }, [enabled, userId, t]);

  return children;
}
