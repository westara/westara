"use client";

import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import { useTranslations } from "next-intl";

import { CaptainViewTabs } from "@/components/captain/captain-view-tabs";
import type { ContractListView } from "@/lib/captain/contracts/contracts-table-shared";
import { cn } from "@/lib/utils";

/** The one line above the contracts: how to group them, and the amount sort. */
export function ContractsListBar({
  view,
  onViewChange,
  canGroup,
  amountSort,
  onAmountSort,
}: {
  view: ContractListView;
  onViewChange: (view: ContractListView) => void;
  canGroup: boolean;
  /** Null: A–Z by name. */
  amountSort: "ascending" | "descending" | null;
  onAmountSort: () => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const Icon =
    amountSort === "descending"
      ? ArrowDown
      : amountSort === "ascending"
        ? ArrowUp
        : ArrowUpDown;
  return (
    <div
      className={cn(
        "accounts-table-utility-bar flex items-end justify-between gap-4",
        "mb-5 md:mb-3",
        !canGroup && "max-md:hidden",
      )}
    >
      {canGroup ? (
        <CaptainViewTabs
          testId="contracts-view"
          ariaLabel={t("viewAria")}
          value={view}
          onChange={onViewChange}
          options={[
            { value: "list", label: t("viewList") },
            { value: "category", label: t("viewByCategory") },
          ]}
        />
      ) : null}
      <button
        type="button"
        aria-label={t("sortByAmount")}
        aria-pressed={amountSort !== null}
        data-testid="contracts-sort-amount"
        onClick={onAmountSort}
        className={cn(
          "captain-type-label captain-focus-ring ml-auto inline-flex h-9 items-center gap-1 whitespace-nowrap rounded-sm px-2 transition-colors hover:text-foreground max-md:hidden",
          amountSort ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {t("lastAmount")}
        <Icon
          className={cn("size-3", amountSort ? "opacity-85" : "opacity-40")}
          aria-hidden
        />
      </button>
    </div>
  );
}
