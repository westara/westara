"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { buildHouseholdUsageUpgradeHref } from "@/lib/billing/plan-upgrade-rescue-shared";
import { cn } from "@/lib/utils";

/**
 * The one calm sentence Free sees about PDF reports, on the Berichte page and
 * behind every PDF button. It never opens by itself.
 */
export function ReportsPlanNote({
  layout = "stacked",
  cta,
}: {
  layout?: "stacked" | "row";
  /** Replaces the default upgrade button, for example a real menu item. */
  cta?: (props: { href: string; label: string }) => ReactNode;
}) {
  const t = useTranslations("reports");
  const billing = useTranslations("household.billing");
  const upgradeHref = buildHouseholdUsageUpgradeHref(
    "saas_pro",
    "reports_gate",
  );
  return (
    <div
      className={cn(
        "flex gap-3",
        layout === "row"
          ? "flex-col sm:flex-row sm:items-center sm:justify-between"
          : "flex-col items-start",
      )}
      data-testid="reports-plan-note"
    >
      <div className="min-w-0 space-y-0.5">
        <p className="text-sm font-medium text-foreground">
          {t("planGate.title", {
            solo: billing("plans.solo"),
            family: billing("plans.family"),
          })}
        </p>
        <p className="captain-type-meta text-pretty text-muted-foreground">
          {t("hub.planNote")}
        </p>
      </div>
      {cta ? (
        cta({ href: upgradeHref, label: t("planGate.cta") })
      ) : (
        <Button
          variant="outline"
          size="sm"
          className="captain-quiet-outline captain-touch h-11 min-h-11 shrink-0 px-4 sm:h-10 sm:min-h-10"
          render={<Link href={upgradeHref} />}
          data-testid="reports-plan-note-cta"
        >
          {t("planGate.cta")}
        </Button>
      )}
    </div>
  );
}
