"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import type { LogbookYearOption } from "@/lib/captain/reports/logbook-shared";
import { cn } from "@/lib/utils";

type YearFilterChipsProps = {
  years: LogbookYearOption[];
  value: string;
  onChange: (year: string) => void;
  totalCount?: number;
  className?: string;
};

export function YearFilterChips({
  years,
  value,
  onChange,
  totalCount,
  className,
}: YearFilterChipsProps) {
  const t = useTranslations("common.filters");

  if (years.length === 0) return null;

  return (
    <fieldset
      className={cn(
        "captain-scroll-hint -mx-1 flex min-w-0 gap-1.5 overflow-x-auto border-0 p-0 px-1 pb-1 md:flex-wrap md:overflow-visible",
        className,
      )}
    >
      <legend className="sr-only">{t("filterByYear")}</legend>
      <Button
        type="button"
        variant={value === "all" ? "default" : "outline"}
        size="sm"
        data-active={value === "all"}
        aria-pressed={value === "all"}
        className="captain-premium-chip captain-filter-chip shrink-0 rounded-full"
        onClick={() => onChange("all")}
      >
        {t("allYears")}
        {totalCount != null ? (
          <span className="ml-1 font-mono tabular-nums opacity-70">
            {totalCount}
          </span>
        ) : null}
      </Button>
      {years.map((entry) => {
        const yearValue = String(entry.year);
        const active = value === yearValue;
        return (
          <Button
            key={entry.year}
            type="button"
            variant={active ? "default" : "outline"}
            size="sm"
            data-active={active}
            aria-pressed={active}
            className="captain-premium-chip captain-filter-chip shrink-0 rounded-full font-mono tabular-nums"
            onClick={() => onChange(yearValue)}
          >
            {entry.year}
            <span className="ml-1 opacity-70">{entry.count}</span>
          </Button>
        );
      })}
    </fieldset>
  );
}
