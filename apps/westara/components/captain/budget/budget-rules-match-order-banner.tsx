"use client";

import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import {
  dismissMatchOrderPreview,
  matchOrderPreviewDismissed,
  subscribeMatchOrderPreview,
} from "@/lib/captain/budget/budget-rules-match-order-shared";
import { formatMessage } from "@/lib/i18n/message-format";

type BudgetRulesMatchOrderBannerProps = {
  count: number;
  ownerId: string;
};

export function BudgetRulesMatchOrderBanner({
  count,
  ownerId,
}: BudgetRulesMatchOrderBannerProps) {
  const t = useTranslations("budget.autopilot");
  const dismissed = useSyncExternalStore(
    subscribeMatchOrderPreview,
    () => matchOrderPreviewDismissed(window.localStorage, ownerId),
    () => false,
  );
  if (dismissed || count <= 0) return null;

  return (
    <p className="flex items-baseline justify-between gap-3">
      <span className="text-sm">
        {formatMessage(t.raw("matchOrder.fact"), { n: String(count) })}
      </span>
      <button
        type="button"
        className="captain-type-meta min-h-11 shrink-0 text-muted-foreground underline-offset-2 hover:underline"
        onClick={() => dismissMatchOrderPreview(window.localStorage, ownerId)}
      >
        {t("matchOrder.dismiss")}
      </button>
    </p>
  );
}
