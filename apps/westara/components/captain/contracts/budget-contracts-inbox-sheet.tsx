"use client";

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { AmountDisplay } from "@/components/ui/amount-display";
import { Button } from "@/components/ui/button";
import { useContractCategoryTitle } from "@/hooks/use-contract-category-title";

import {
  type HouseholdContractRow,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";

export function BudgetContractsInboxSheet({
  open,
  rows,
  rejectedRows,
  scanning,
  onOpenChange,
  onScan,
  onConfirm,
  onSplit,
  onReject,
  onRestore,
}: {
  open: boolean;
  rows: readonly HouseholdContractRow[];
  rejectedRows: readonly HouseholdContractRow[];
  scanning: boolean;
  onOpenChange: (open: boolean) => void;
  onScan: () => void;
  onConfirm: (id: string) => void;
  onSplit: (id: string) => void;
  onReject: (id: string) => void;
  onRestore: (id: string) => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const categoryTitle = useContractCategoryTitle();
  const [showRejected, setShowRejected] = useState(false);

  return (
    <BudgetSheet open={open} onOpenChange={onOpenChange}>
      <BudgetSheetHeader title={t("inbox")} subtitle={t("inboxSubtitle")} />
      <BudgetSheetBody>
        {rows.length === 0 ? (
          <p className="py-6 text-sm text-muted-foreground">
            {t("inboxEmpty")}
          </p>
        ) : (
          <ul className="divide-y divide-border/40">
            {rows.map((row) => (
              <li key={row.id} className="flex flex-col gap-3 py-3 first:pt-0">
                <div className="flex items-start justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-start gap-3">
                    <BudgetCategoryTile category={row.category ?? ""} />
                    <div className="min-w-0">
                      <p className="text-base font-medium leading-6">
                        {visibleContractName(row.displayName, t("untitled"))}
                      </p>
                      <p className="captain-type-meta text-muted-foreground">
                        {t(`cadences.${row.cadence}`)}
                        {row.category
                          ? ` · ${categoryTitle(row.category)}`
                          : ""}
                        {(row.evidenceBookings?.length ?? 0) > 0
                          ? ` · ${t("evidenceCount", { count: row.evidenceBookings.length })}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  {row.lastAmount != null ? (
                    <span className="inline-flex h-6 shrink-0 items-center">
                      <AmountDisplay
                        value={row.lastAmount}
                        currency={row.currency}
                        size="md"
                        signed={false}
                        className="text-foreground"
                      />
                    </span>
                  ) : null}
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button
                    type="button"
                    size="sm"
                    className="captain-button-gold captain-touch"
                    onClick={() => onConfirm(row.id)}
                  >
                    {t("confirm")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="captain-touch"
                    onClick={() => onSplit(row.id)}
                  >
                    {t("split")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="captain-touch"
                    onClick={() => onReject(row.id)}
                  >
                    {t("reject")}
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
        {rejectedRows.length > 0 ? (
          <div className="border-t border-border/20 pt-4">
            <button
              type="button"
              className="captain-type-meta captain-touch captain-focus-ring rounded-sm text-muted-foreground hover:text-foreground"
              aria-expanded={showRejected}
              onClick={() => setShowRejected((openRejected) => !openRejected)}
            >
              {t("rejectedCount", { count: rejectedRows.length })}
            </button>
            {showRejected ? (
              <ul className="mt-3 divide-y divide-border/40">
                {rejectedRows.map((row) => (
                  <li
                    key={row.id}
                    className="flex flex-wrap items-center justify-between gap-3 py-3"
                  >
                    <div className="flex min-w-0 flex-1 items-start gap-3">
                      <BudgetCategoryTile category={row.category ?? ""} />
                      <div className="min-w-0">
                        <p className="text-base font-medium leading-6">
                          {visibleContractName(row.displayName, t("untitled"))}
                        </p>
                        <p className="captain-type-meta text-muted-foreground">
                          {t(`cadences.${row.cadence}`)}
                          {row.category
                            ? ` · ${categoryTitle(row.category)}`
                            : ""}
                        </p>
                      </div>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="captain-touch"
                      onClick={() => onRestore(row.id)}
                    >
                      {t("restore")}
                    </Button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        ) : null}
      </BudgetSheetBody>
      <BudgetSheetFooter>
        <Button
          type="button"
          variant="outline"
          className="captain-touch h-11 min-h-11 w-full sm:h-10 sm:min-h-10"
          disabled={scanning}
          onClick={onScan}
        >
          {scanning ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : null}
          {t("scan")}
        </Button>
      </BudgetSheetFooter>
    </BudgetSheet>
  );
}
