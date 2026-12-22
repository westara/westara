"use client";

import { ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { BudgetCategoryIcon } from "@/components/captain/budget/budget-category-icon";
import { CaptainHelpInfotip } from "@/components/captain/captain-help-infotip";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useNoticeHides } from "@/hooks/use-notice-hides";
import {
  type Expense90dFact,
  visibleExpense90dFacts,
} from "@/lib/captain/ai/expense-90d-audit-shared";
import { toReadableMerchantCase } from "@/lib/captain/budget/derive-card-merchant-shared";
import { isNoticeHidden } from "@/lib/captain/notices/notices-shared";

type Expense90dAuditBlockProps = {
  facts: readonly Expense90dFact[];
};

export function Expense90dAuditBlock({ facts }: Expense90dAuditBlockProps) {
  const t = useTranslations("expense90dAudit");
  const tBudget = useTranslations("budget");
  const { money, signed } = useFormatBaseMoney();
  const { data: session } = useSession();
  const userId = session?.user?.id ?? "";
  const { entries, snooze } = useNoticeHides(userId);
  const [nowMs] = useState(() => Date.now());

  const visible = useMemo(() => {
    const hidden = new Set<string>();
    for (const fact of facts) {
      if (isNoticeHidden(entries[fact.id], nowMs)) hidden.add(fact.id);
    }
    return visibleExpense90dFacts(facts, hidden);
  }, [entries, facts, nowMs]);

  if (visible.length === 0) return null;

  function formatCategoryLabel(fact: Expense90dFact): string {
    if (fact.labels.categoryKey) {
      return tBudget(`categories.${fact.labels.categoryKey}`);
    }
    return fact.labels.customCategory ?? fact.labels.payee ?? "";
  }

  function rowTitle(fact: Expense90dFact): string {
    if (fact.kind === "category_mover") return formatCategoryLabel(fact);
    const payee = toReadableMerchantCase(fact.labels.payee ?? "");
    return payee || formatCategoryLabel(fact);
  }

  function rowAmount(fact: Expense90dFact): string {
    if (fact.kind === "category_mover")
      return money(fact.values.current90 ?? 0);
    return money(fact.values.amount ?? 0);
  }

  function rowChip(fact: Expense90dFact): string {
    if (fact.kind === "new_recurring") {
      return t("chips.count", { count: fact.values.count ?? 0 });
    }
    if (fact.kind === "spike") {
      return signed((fact.values.amount ?? 0) - (fact.values.median ?? 0));
    }
    return signed(fact.values.delta ?? 0);
  }

  function whyText(fact: Expense90dFact): string {
    switch (fact.kind) {
      case "category_mover":
        return t("whyBody.category_mover", {
          current90: money(fact.values.current90 ?? 0),
          previous90: money(fact.values.previous90 ?? 0),
          delta: money(fact.values.delta ?? 0),
        });
      case "spike":
        return t("whyBody.spike", {
          amount: money(fact.values.amount ?? 0),
          usual: money(fact.values.median ?? 0),
        });
      case "new_recurring":
        return t("whyBody.new_recurring", {
          count: fact.values.count ?? 0,
          amount: money(fact.values.amount ?? 0),
        });
      default:
        return "";
    }
  }

  // One quiet line per fact, like the in-page hints (2026-12-21): name,
  // amount and change, why it stands out, then the link and the chrome.
  return (
    <section
      className="captain-hint-card expense-90d-audit"
      aria-label={t("title")}
      data-testid="expense-90d-audit"
    >
      <h2 className="expense-90d-audit__title">{t("title")}</h2>
      <ul className="m-0 list-none p-0">
        {visible.map((fact) => {
          const iconCategory =
            fact.labels.iconCategory || fact.labels.customCategory || "";
          return (
            <li
              key={fact.id}
              className="captain-hint-row expense-90d-audit__row"
              data-hint-row
              data-testid="expense-90d-audit-row"
              data-kind={fact.kind}
            >
              <span aria-hidden className="captain-hint-row__icon">
                <BudgetCategoryIcon
                  category={iconCategory}
                  className="size-[1.125rem]"
                />
              </span>
              <p className="captain-hint-row__text">
                <span className="captain-hint-row__title">
                  {rowTitle(fact)}
                </span>{" "}
                <span className="expense-90d-audit__figures">
                  <span className="font-mono font-semibold tabular-nums text-foreground">
                    {rowAmount(fact)}
                  </span>{" "}
                  <span className="expense-90d-audit__chip font-mono tabular-nums">
                    {rowChip(fact)}
                  </span>
                </span>
                <span aria-hidden className="captain-hint-row__sep">
                  {" · "}
                </span>
                <span className="captain-hint-row__sentence">
                  {t(`reasons.${fact.kind}`)}
                </span>
              </p>
              <Link
                href={fact.href}
                className="overview-insights__link captain-focus-ring captain-hint-row__link min-h-11 sm:min-h-10"
                data-testid="expense-90d-audit-action"
              >
                {t(`links.${fact.kind}`)}
                <ChevronRight aria-hidden />
              </Link>
              <div
                className="captain-hint-row__chrome flex shrink-0 items-center gap-3 sm:gap-1"
                data-testid="expense-90d-audit-chrome"
              >
                <CaptainHelpInfotip
                  ariaLabel={t("why")}
                  help={whyText(fact)}
                  side="top"
                  align="end"
                  triggerClassName="expense-90d-audit__why captain-touch size-11 sm:size-10"
                  iconClassName="size-4"
                />
                <button
                  type="button"
                  className="expense-90d-audit__dismiss captain-focus-ring captain-touch inline-flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground sm:size-10"
                  aria-label={t("dismissAria")}
                  onClick={() => snooze(fact.id, "hint")}
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
