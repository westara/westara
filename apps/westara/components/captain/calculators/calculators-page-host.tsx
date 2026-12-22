"use client";

import { type ReactNode, Suspense } from "react";
import { CalculatorsNavTabs } from "@/components/captain/calculators/calculators-nav-tabs";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";

type CalculatorsPageHostProps = {
  eyebrow: string;
  title: string;
  description?: string;
  infoTip?: string;
  /** Household person chip. Off for calculators that read no household data. */
  showPersonFilter?: boolean;
  children: ReactNode;
};

/** Page shell for every calculator: title, person chip, the calculator tabs. */
export function CalculatorsPageHost({
  eyebrow,
  title,
  description,
  infoTip,
  showPersonFilter = true,
  children,
}: CalculatorsPageHostProps) {
  return (
    <CaptainPageShell
      className="reports-phone-page"
      eyebrow={eyebrow}
      title={title}
      titleBadge={
        showPersonFilter ? (
          <Suspense fallback={null}>
            <HouseholdPersonFilterChip />
          </Suspense>
        ) : undefined
      }
      description={description}
      infoTip={infoTip}
      wide
      compact
      showDescription
    >
      <div className="reports-page-calm fleet-stagger">
        <CalculatorsNavTabs />
        {children}
      </div>
    </CaptainPageShell>
  );
}
