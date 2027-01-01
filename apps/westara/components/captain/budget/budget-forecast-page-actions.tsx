"use client";

import { CalendarRange, Plus, Share2, Trash2 } from "lucide-react";
import { useBudgetDraftBasisLabel } from "@/components/captain/budget/budget-draft-basis-note";
import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import {
  PdfMenuItem,
  useRestoreFocusAfterBusy,
} from "@/components/captain/reports/pdf-menu-item";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { SegmentedControl } from "@/components/ui/segmented-control";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import type { YearForecastLine } from "@/lib/captain/budget/budget-shared";
import { useReportsAccess } from "@/providers/captain-reports-access";

type BudgetForecastPageActionsProps = {
  year: number;
  yearOptions: number[];
  sheetOpen: boolean;
  onYearChange: (year: number) => void;
  onSheetClose: () => void;
  forecastCopy: {
    actionsMenuAria: string;
    addLine: string;
    buildPlanToolbar: string;
    clearYearPlan: (year: number) => string;
    exportPdf: string;
    exportPdfPreparing: string;
    sharePdf: string;
  };
  budgetCopy: {
    periodFilters: { yearLabel: string };
  };
  showBuildPlan: boolean;
  /** Booked months among the last twelve. */
  draftBasisMonths: number;
  plannedInViewedYear: number;
  onOpenCreate: (
    month?: number,
    flow?: BudgetFlow,
    prefill?: {
      category: string;
      entryKind: YearForecastLine["entryKind"];
      recurrence: YearForecastLine["recurrence"];
    },
    isNewLine?: boolean,
  ) => void;
  onOpenDraftSheet: () => void;
  onClearYear: () => void;
  canExportPdf: boolean;
  pdfBusy: boolean;
  onExportPdf: () => void;
  onSharePdf: () => void;
  canSharePdf: boolean;
};

export function BudgetForecastPageActions({
  year,
  yearOptions,
  sheetOpen,
  onYearChange,
  onSheetClose,
  forecastCopy: forecast,
  budgetCopy,
  showBuildPlan,
  draftBasisMonths,
  plannedInViewedYear,
  onOpenCreate,
  onOpenDraftSheet,
  onClearYear,
  canExportPdf,
  pdfBusy,
  onExportPdf,
  onSharePdf,
  canSharePdf,
}: BudgetForecastPageActionsProps) {
  const pdfTriggerRef = useRestoreFocusAfterBusy<HTMLButtonElement>(pdfBusy);
  const basisLabel = useBudgetDraftBasisLabel();
  const reportsAllowed = useReportsAccess();
  return (
    <>
      <SegmentedControl
        aria-label={budgetCopy.periodFilters.yearLabel}
        className="captain-page-header__year captain-year-switch w-auto shrink-0"
        value={String(year)}
        options={yearOptions.map((optionYear) => ({
          value: String(optionYear),
          label: String(optionYear),
        }))}
        onChange={(next) => {
          if (sheetOpen) onSheetClose();
          onYearChange(Number(next));
        }}
      />
      <DropdownMenu>
        <DropdownMenuTrigger
          type="button"
          aria-label={forecast.actionsMenuAria}
          title={forecast.actionsMenuAria}
          data-testid="budget-forecast-options-menu"
          ref={pdfTriggerRef}
          disabled={pdfBusy}
          render={<CaptainGhostOverflowButton busy={pdfBusy} />}
        />
        <DropdownMenuContent
          align="end"
          className="min-w-[12.5rem] max-w-[min(18rem,calc(100vw-1.5rem))]"
        >
          <DropdownMenuItem
            onClick={() => onOpenCreate(undefined, undefined, undefined, true)}
            data-testid="budget-forecast-add-line"
            className="items-start gap-2 py-2"
          >
            <Plus className="mt-0.5 size-3.5 shrink-0 opacity-70" aria-hidden />
            <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
              {forecast.addLine}
            </span>
          </DropdownMenuItem>
          {showBuildPlan ? (
            <DropdownMenuItem
              onClick={onOpenDraftSheet}
              data-testid="budget-forecast-build-plan"
              className="items-start gap-2 py-2"
            >
              <CalendarRange
                className="mt-0.5 size-3.5 shrink-0 opacity-70"
                aria-hidden
              />
              <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                {forecast.buildPlanToolbar}
                <span className="captain-type-meta block text-muted-foreground">
                  {basisLabel(draftBasisMonths)}
                </span>
              </span>
            </DropdownMenuItem>
          ) : null}
          {plannedInViewedYear > 0 ? (
            <DropdownMenuItem
              variant="destructive"
              onClick={onClearYear}
              data-testid="budget-forecast-clear-year"
              className="items-start gap-2 py-2"
            >
              <Trash2
                className="mt-0.5 size-3.5 shrink-0 opacity-70"
                aria-hidden
              />
              <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                {forecast.clearYearPlan(year)}
              </span>
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuSeparator />
          <PdfMenuItem
            onExport={onExportPdf}
            busy={pdfBusy}
            disabled={!canExportPdf}
            label={forecast.exportPdf}
            busyLabel={forecast.exportPdfPreparing}
            testId="budget-forecast-export-pdf"
            className="items-start py-2"
          />
          {canSharePdf && reportsAllowed ? (
            <DropdownMenuItem
              disabled={!canExportPdf || pdfBusy}
              onClick={() => void onSharePdf()}
              data-testid="budget-forecast-share-pdf"
              className="items-start gap-2 py-2"
            >
              <Share2
                className="mt-0.5 size-3.5 shrink-0 opacity-70"
                aria-hidden
              />
              <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                {forecast.sharePdf}
              </span>
            </DropdownMenuItem>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
    </>
  );
}
