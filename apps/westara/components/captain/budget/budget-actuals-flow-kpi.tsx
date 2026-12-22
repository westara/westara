"use client";

import { ArrowDownRight } from "lucide-react";

import { KpiCard } from "@/components/captain/kpi-card";
import { BUDGET_KPI_CARD_CLASS } from "@/lib/captain/budget/budget-ui-shared";
import { cn } from "@/lib/utils";

type BudgetActualsFlowKpiProps = {
  label: string;
  value: string;
  ariaLabel: string;
  pressed: boolean;
  onJump: () => void;
  accent?: boolean;
  valueClassName?: string;
};

export function ActualsKpiJumpArrow() {
  return (
    <span className="fleet-kpi-jump-arrow" aria-hidden>
      <ArrowDownRight className="size-3.5" />
    </span>
  );
}

/** Actuals Rein / Raus — jump to the category table and filter that flow. */
export function BudgetActualsFlowKpi({
  label,
  value,
  ariaLabel,
  pressed,
  onJump,
  accent,
  valueClassName,
}: BudgetActualsFlowKpiProps) {
  return (
    <KpiCard
      label={label}
      value={value}
      accent={accent}
      valueClassName={valueClassName}
      density="bridge"
      className={cn(BUDGET_KPI_CARD_CLASS, pressed && "fleet-kpi--jump-on")}
      onClick={onJump}
      pressed={pressed}
      actionAriaLabel={ariaLabel}
      labelAction={<ActualsKpiJumpArrow />}
    />
  );
}
