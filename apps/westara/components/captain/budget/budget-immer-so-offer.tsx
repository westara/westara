"use client";

import { Check } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { ImmerSoPreview } from "@/lib/captain/budget/budget-rules-immer-so-shared";

export type BudgetImmerSoView = ImmerSoPreview & {
  phase: "quiet" | "evidence";
  savedCount: number | null;
  savedRuleId: string | null;
};

type BudgetImmerSoOfferProps = {
  view: BudgetImmerSoView;
  categoryLabel: string;
  busy: boolean;
  onRemember: () => void;
  onSuppress: () => void;
  onYes: () => void;
  onLater: () => void;
};

export function BudgetImmerSoOffer({
  view,
  categoryLabel,
  busy,
  onRemember,
  onSuppress,
  onYes,
  onLater,
}: BudgetImmerSoOfferProps) {
  const t = useTranslations("budget.miniSheet.immerSo");
  const saved = view.savedCount != null;
  const olderCount = view.savedCount ?? 0;

  // The booking is already saved when this shows: it replaces the sheet's
  // Cancel / Update footer, so nobody thinks a second Update is needed.
  return (
    <div className="space-y-3" data-testid="budget-immer-so-offer">
      <p
        className="flex items-center gap-1.5 text-sm font-medium text-foreground"
        role="status"
      >
        <Check
          className="size-4 shrink-0 text-[var(--captain-gold)]"
          aria-hidden
        />
        {saved ? t("ruleSaved") : t("savedAs", { category: categoryLabel })}
      </p>
      {!saved ? (
        <div className="space-y-1">
          <p className="captain-type-meta text-foreground">
            {t("question", { category: categoryLabel })}
          </p>
          {view.phase === "evidence" ? (
            <p className="captain-type-meta line-clamp-2 break-words text-muted-foreground">
              {t("evidence", {
                count: view.evidenceCount,
                payee: view.payeeLabel,
                category: categoryLabel,
              })}
            </p>
          ) : null}
        </div>
      ) : olderCount > 0 ? (
        <p className="captain-type-meta text-foreground">
          {t("changeOlder", { count: olderCount, category: categoryLabel })}
        </p>
      ) : null}
      {saved && olderCount === 0 ? (
        <Button
          type="button"
          className="captain-button-gold captain-touch h-11 w-full sm:h-10"
          onClick={onLater}
          data-testid="budget-immer-so-done"
        >
          {t("done")}
        </Button>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          <Button
            type="button"
            variant="outline"
            className="captain-touch h-11 sm:h-10"
            disabled={busy}
            onClick={onLater}
          >
            {saved ? t("later") : t("notNow")}
          </Button>
          <Button
            type="button"
            className="captain-button-gold captain-touch h-11 sm:h-10"
            disabled={busy}
            onClick={saved ? onYes : onRemember}
            data-testid={
              saved ? "budget-immer-so-yes" : "budget-immer-so-remember"
            }
          >
            {saved ? t("changeThem") : t("remember")}
          </Button>
        </div>
      )}
      {saved ? null : (
        <button
          type="button"
          className="captain-touch mx-auto block min-h-9 px-2 captain-type-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
          disabled={busy}
          onClick={onSuppress}
        >
          {t("neverAsk")}
        </button>
      )}
    </div>
  );
}
