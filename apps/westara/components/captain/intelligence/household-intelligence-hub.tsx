"use client";

import Link from "next/link";
import { useState } from "react";

import { HouseholdScenariosPanel } from "@/components/captain/intelligence/household-scenarios-panel";
import { CaptainStatusPill } from "@/components/captain/status-pill";
import { useBudgetAiCopy } from "@/hooks/use-budget-ai-copy";
import type { BudgetIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";
import type { RadarXaiConnectionStatus } from "@/lib/captain/ai/stock-intelligence-status-shared";
import {
  radarXaiStatusPillTone,
  resolveRadarXaiBadgeKind,
} from "@/lib/captain/ai/stock-intelligence-status-shared";

type HouseholdIntelligenceHubProps = {
  captainName: string;
  years: number[];
  defaultYear: number;
  defaultMonth: number;
  xaiStatus: RadarXaiConnectionStatus;
};

/**
 * Frozen `/budget/intelligence` destination. Do not grow features (docs/ai-contract.md).
 * Not part of Ask Westara. Bank statement capture lives on Import + Actuals.
 */
export function HouseholdIntelligenceHub({
  captainName,
  years,
  defaultYear,
  defaultMonth,
  xaiStatus,
}: HouseholdIntelligenceHubProps) {
  const copy = useBudgetAiCopy();
  const [year, setYear] = useState(defaultYear);
  const [month, setMonth] = useState(defaultMonth);
  const [budgetResult, setBudgetResult] =
    useState<BudgetIntelligenceResult | null>(null);

  const pathKind = resolveRadarXaiBadgeKind(xaiStatus);
  const statusTone = radarXaiStatusPillTone(pathKind);
  const pathHint =
    pathKind === "setup_needed"
      ? copy.connectionHintSetup
      : pathKind === "plan_required"
        ? copy.connectionHintPlan
        : null;
  const statusLabel = copy.connectionBadgeLabel(pathKind);

  return (
    <div className="household-page-calm fleet-stagger min-w-0 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <div className="min-w-0 flex-1">
          {pathHint ? (
            <p className="captain-type-meta text-muted-foreground">
              {pathHint}
            </p>
          ) : null}
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2.5">
          <CaptainStatusPill
            tone={statusTone}
            label={statusLabel}
            title={statusLabel}
          />
          <Link
            href="/settings/integrations#intelligence"
            className="captain-type-meta font-medium text-foreground/80 underline-offset-2 transition-colors hover:text-foreground hover:underline"
          >
            {copy.grokHub}
          </Link>
        </div>
      </div>

      <HouseholdScenariosPanel
        captainName={captainName}
        years={years}
        year={year}
        month={month}
        onYearChange={setYear}
        onMonthChange={setMonth}
        result={budgetResult}
        onResultChange={setBudgetResult}
      />
    </div>
  );
}
