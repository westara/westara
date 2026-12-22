"use client";

import Link from "next/link";

import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { Illustration } from "@/components/captain/illustration";
import { Button } from "@/components/ui/button";
import { CAPTAIN_EMPTY_BTN_GOLD } from "@/lib/captain/core/ui-classes-shared";

export type ReportsPlanUpsellCopy = {
  eyebrow: string;
  pageTitle: string;
  title: string;
  body: string;
  planLine: string;
  cta: string;
};

/** Free tarif on a report route: calm plan note, no report data, no error. */
export function ReportsPlanUpsell({
  copy,
  upgradeHref,
}: {
  copy: ReportsPlanUpsellCopy;
  upgradeHref: string;
}) {
  return (
    <CaptainPageShell
      eyebrow={copy.eyebrow}
      title={copy.pageTitle}
      wide
      compact
    >
      <div data-testid="reports-plan-upsell">
        <CaptainEmptyState
          picture={<Illustration name="no-reports" />}
          title={copy.title}
          description={copy.body}
        >
          <p
            className="text-muted-foreground w-full text-center text-xs"
            data-testid="reports-plan-upsell-plan"
          >
            {copy.planLine}
          </p>
          <Button
            variant="gold"
            className={CAPTAIN_EMPTY_BTN_GOLD}
            render={<Link href={upgradeHref} />}
            data-testid="reports-plan-upsell-cta"
          >
            {copy.cta}
          </Button>
        </CaptainEmptyState>
      </div>
    </CaptainPageShell>
  );
}
