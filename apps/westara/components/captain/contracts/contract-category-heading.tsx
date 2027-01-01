"use client";

import { useTranslations } from "next-intl";

import { AmountDisplay } from "@/components/ui/amount-display";
import type { YearlyPaymentCurrencySum } from "@/lib/captain/contracts/contracts-table-shared";

/** One quiet line above a category's contracts, below them in weight. */
export function ContractCategoryHeading({
  label,
  count,
  sums,
}: {
  label: string;
  count: number;
  sums: readonly YearlyPaymentCurrencySum[];
}) {
  const t = useTranslations("pages.budgetContracts");
  return (
    <div className="captain-type-meta flex w-full min-w-0 items-baseline justify-between gap-4 text-muted-foreground">
      <h2 className="min-w-0 truncate font-medium text-foreground">
        {label}
        <span className="font-normal text-muted-foreground">
          {" · "}
          {t("categoryGroupCount", { count })}
        </span>
      </h2>
      {sums.length > 0 ? (
        <span className="flex shrink-0 items-baseline gap-1.5 whitespace-nowrap">
          {sums.map((item) => (
            <AmountDisplay
              key={item.currency}
              value={item.total}
              currency={item.currency}
              size="sm"
              signed={false}
              className="text-muted-foreground"
            />
          ))}
          <span>{t("perYearMark")}</span>
        </span>
      ) : null}
    </div>
  );
}
