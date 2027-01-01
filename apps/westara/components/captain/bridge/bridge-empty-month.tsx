import { Plus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { BridgePreviewFigure } from "@/components/captain/bridge/bridge-preview-figure";
import { BridgePreviewLinkCard } from "@/components/captain/bridge/bridge-preview-link-card";
import { Button } from "@/components/ui/button";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { CAPTAIN_EMPTY_BTN_OUTLINE } from "@/lib/captain/core/ui-classes-shared";

/**
 * Haushalt in a month without bookings: every card keeps the place it has in
 * a full month. What is known stays real (the plan, the glance facts, the
 * months before, the goals); Kategorien and Ausgaben are drawn until the
 * first booking fills them.
 */
export function BridgeEmptyMonth({
  title,
  addHref,
  bookingsHref,
  plan,
  glance,
  chart,
  goals,
}: {
  title: string;
  /** Null for a month that is over: nothing to log there now. */
  addHref: string | null;
  bookingsHref: string;
  plan: ReactNode;
  glance: ReactNode;
  chart: ReactNode;
  goals: ReactNode;
}) {
  const t = useTranslations("bridge.preview");
  const { charts } = useBridgeCopy();
  const { spendPage } = useBudgetCopy();
  const fillHref = addHref ?? bookingsHref;
  return (
    <>
      <div className="bridge-dashboard-card bridge-hh-empty-month">
        <div className="bridge-hh-empty-month__copy">
          <h3 className="bridge-hh-empty-month__title">{title}</h3>
          {addHref ? (
            <p className="bridge-preview__text">{t("monthEmpty")}</p>
          ) : null}
          <div className="bridge-hh-empty-month__actions">
            {addHref ? (
              <Button
                variant="outline"
                className={CAPTAIN_EMPTY_BTN_OUTLINE}
                render={<Link href={addHref} />}
              >
                <Plus className="size-3.5" aria-hidden />
                {spendPage.addBookingAria}
              </Button>
            ) : (
              <Link
                href={bookingsHref}
                className="bridge-cashflow-cta captain-focus-ring"
              >
                {charts.cashflowActualsCta}
              </Link>
            )}
          </div>
        </div>
        {plan ?? <BridgePreviewFigure id="cashflow" />}
      </div>
      <div
        className="bridge-hh-row"
        data-row="where"
        data-split={glance ? "1" : "0"}
      >
        <BridgePreviewLinkCard
          id="categories"
          title={charts.categoriesTitle}
          text={t("categories")}
          href={fillHref}
        />
        {glance}
      </div>
      <div
        className="bridge-hh-row"
        data-row="trend"
        data-split={goals ? "1" : "0"}
      >
        {chart ?? (
          <BridgePreviewLinkCard
            id="spending"
            title={charts.cashflowDailyTitle}
            text={t("spending")}
            href={fillHref}
          />
        )}
        {goals ? <div className="bridge-hh-row__side">{goals}</div> : null}
      </div>
    </>
  );
}
