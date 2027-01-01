"use client";

import Link from "next/link";
import { useId } from "react";

import { BridgeCategoryUnassignedLine } from "@/components/captain/bridge/bridge-category-plan-card";
import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  BRIDGE_CATEGORY_UNASSIGNED,
  type BridgeCategorySpend,
} from "@/lib/captain/bridge/bridge-category-plan-shared";

/**
 * Haushalt without a budget: where the month's money went, one bar per
 * category. Each row opens that category's bookings. Hidden amounts hide
 * the bars too.
 */
export function BridgeCategorySpendCard({
  spend,
  categoryLabel,
  rowHref,
  amountsHidden,
}: {
  spend: BridgeCategorySpend;
  categoryLabel: (category: string) => string;
  /** Null: the month's spending across all categories. */
  rowHref: (category: string | null) => string;
  amountsHidden: boolean;
}) {
  const headingId = useId();
  const copy = useBudgetCopy().spendPage;
  const { money } = useFormatBaseMoney();
  const lines = [
    ...spend.rows.map((row) => ({
      key: row.category,
      label: categoryLabel(row.category),
      href: rowHref(row.category),
      actual: row.actual,
    })),
    ...(spend.rest
      ? [
          {
            key: "__rest",
            label: copy.heroLegendRest(spend.rest.count),
            href: rowHref(null),
            actual: spend.rest.actual,
          },
        ]
      : []),
  ];
  const showBars = !amountsHidden && lines.length >= 2;
  return (
    <section
      className="bridge-category-plan bridge-category-spend"
      aria-labelledby={headingId}
      data-bridge-category-spend=""
    >
      <h3 className="bridge-dash-title" id={headingId}>
        {copy.heroLegendTitle}
      </h3>
      {lines.length > 0 ? (
        <ul className="bridge-category-spend__rows">
          {lines.map((line) => (
            <li key={line.key}>
              <Link
                href={line.href}
                className="bridge-category-spend__row captain-focus-ring"
              >
                <span className="bridge-category-watch__name">
                  {line.label}
                </span>
                <span className="bridge-category-watch__ist">
                  {amountsHidden ? (
                    <BridgePrivacyDots />
                  ) : (
                    <FormattedAmount text={money(line.actual)} />
                  )}
                </span>
                {showBars ? (
                  <span className="bridge-category-spend__bar" aria-hidden>
                    <span
                      style={{
                        inlineSize: `${(line.actual / spend.scale) * 100}%`,
                      }}
                    />
                  </span>
                ) : null}
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {spend.unassigned ? (
        <BridgeCategoryUnassignedLine
          actual={spend.unassigned.actual}
          href={rowHref(BRIDGE_CATEGORY_UNASSIGNED)}
          amountsHidden={amountsHidden}
        />
      ) : null}
    </section>
  );
}
