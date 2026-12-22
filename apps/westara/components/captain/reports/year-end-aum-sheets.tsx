"use client";

import { Camera, Check, ChevronDown, Loader2 } from "lucide-react";
import { useEffect, useId, useMemo, useRef, useState } from "react";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { MoneyAmountField } from "@/components/captain/money-amount-field";
import { YearEndAumImportPanel } from "@/components/captain/year-end-aum-import-panel";
import { Button } from "@/components/ui/button";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { GermanNumberInput } from "@/components/ui/german-number-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useIsMobile } from "@/hooks/use-mobile";
import type { useReportsCopy } from "@/hooks/use-reports-copy";
import { parseGermanNumberInput } from "@/lib/captain/core/number-input-shared";
import { CAPTAIN_TOOLBAR_CONTROL_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import type { LivePortfolioSnapshot } from "@/lib/captain/reports/aum-report-shared";
import { cn } from "@/lib/utils";

export type Draft = {
  year: string;
  asOfDate: string;
  totalAum: string;
  stocksEur: string;
  btcEur: string;
  cashEur: string;
  taxRefundEur: string;
  btcWeightPct: string;
  notes: string;
};

export function parseOptionalAmount(value: string): number | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const n = parseGermanNumberInput(trimmed);
  return n != null && n >= 0 ? n : null;
}

type UploadHistorySheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  existingYears: number[];
  copy: ReturnType<typeof useReportsCopy>;
  isMobile: boolean;
};

export function UploadHistorySheet({
  open,
  onOpenChange,
  existingYears,
  copy,
  isMobile,
}: UploadHistorySheetProps) {
  const side = isMobile ? "bottom" : "right";
  const isBottom = side === "bottom";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={side}
        dismiss="drag"
        className={cn(
          "captain-sheet captain-trade-sheet flex w-full flex-col gap-0 overflow-hidden overscroll-y-contain border-l border-[var(--captain-gold)]/15 bg-card p-0 sm:max-w-lg",
          isBottom && "max-h-[min(92dvh,720px)]",
          isBottom && "rounded-t-[1.25rem] border-b-0",
        )}
        style={{
          paddingBottom: isBottom
            ? "env(safe-area-inset-bottom, 0px)"
            : undefined,
        }}
        aria-labelledby="year-end-upload-sheet-title"
      >
        <SheetHeader className="shrink-0 space-y-1 border-b border-border/30 px-6 py-5 pr-12 text-left md:px-7">
          <p className="captain-type-label text-[var(--captain-gold-dim)]">
            {copy.aum.import.eyebrow}
          </p>
          <SheetTitle
            id="year-end-upload-sheet-title"
            className="text-balance font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg"
          >
            {copy.aum.import.title}
          </SheetTitle>
          <SheetDescription className="captain-type-meta text-pretty leading-relaxed text-muted-foreground">
            {copy.aum.import.description}
          </SheetDescription>
        </SheetHeader>

        {open ? (
          <YearEndAumImportPanel
            key={existingYears.join(",")}
            existingYears={existingYears}
            embedded
            onComplete={() => onOpenChange(false)}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

type SnapshotCtaProps = {
  snapshotYear: number;
  snapshotExists: boolean;
  liveSnapshot: LivePortfolioSnapshot;
  leftOutNote?: string | null;
  onClick: () => void;
  copy: ReturnType<typeof useReportsCopy>;
};

export function SnapshotCta({
  snapshotYear,
  snapshotExists,
  liveSnapshot,
  leftOutNote,
  onClick,
  copy,
}: SnapshotCtaProps) {
  const { money } = useFormatBaseMoney();
  const previewTotal = snapshotExists
    ? null
    : liveSnapshot.hasData
      ? liveSnapshot.totalAum
      : null;

  return (
    <article className="rounded-xl border border-border/60 bg-card p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="space-y-2">
          <p className="captain-type-label text-[var(--captain-gold-dim)]">
            {copy.aum.snapshot.eyebrow}
          </p>
          <h3 className="font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
            {snapshotExists
              ? copy.aum.snapshot.updateTitle(snapshotYear)
              : copy.aum.snapshot.createTitle(snapshotYear)}
          </h3>
          <p className="max-w-xl captain-type-meta text-muted-foreground">
            {snapshotExists
              ? copy.aum.snapshot.reviewExisting(snapshotYear)
              : copy.aum.snapshot.prefillLive}
            {leftOutNote ? (
              <span className="mt-1 block" data-testid="year-end-left-out">
                {leftOutNote}
              </span>
            ) : null}
            {previewTotal != null ? (
              <span className="mt-1 block font-mono text-sm font-semibold tabular-nums text-foreground">
                {copy.aum.snapshot.liveTotal(money(previewTotal))}
              </span>
            ) : null}
          </p>
        </div>
        <Button
          type="button"
          variant="gold"
          className="captain-touch h-11 min-h-11 shrink-0 gap-2 captain-bg-gold captain-bg-gold-hover captain-text-on-gold sm:h-10 sm:min-h-10"
          data-testid="year-end-snapshot-cta"
          onClick={onClick}
        >
          <Camera className="size-4" aria-hidden />
          {snapshotExists
            ? copy.aum.snapshot.updateButton(snapshotYear)
            : copy.aum.snapshot.createButton(snapshotYear)}
        </Button>
      </div>
    </article>
  );
}

type EntrySheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  draft: Draft;
  onDraftChange: (draft: Draft) => void;
  onSave: () => void;
  saving: boolean;
  yearLocked?: boolean;
  prefillHint?: string;
  /** Holdings left out of the prefill or the saved current year. */
  leftOutNote?: string;
  /** Quiet metadata for existing rows — not shown on list surfaces. */
  lastSavedLabel?: string;
  copy: ReturnType<typeof useReportsCopy>;
  cashLabel: string;
};

function draftHasBreakdown(draft: Draft): boolean {
  return (
    draft.stocksEur.trim().length > 0 ||
    draft.btcEur.trim().length > 0 ||
    draft.cashEur.trim().length > 0 ||
    draft.taxRefundEur.trim().length > 0 ||
    draft.btcWeightPct.trim().length > 0
  );
}

export function EntrySheet({
  open,
  onOpenChange,
  title,
  draft,
  onDraftChange,
  onSave,
  saving,
  yearLocked = false,
  prefillHint,
  leftOutNote,
  lastSavedLabel,
  copy,
  cashLabel,
}: EntrySheetProps) {
  const { money } = useFormatBaseMoney();
  const isMobile = useIsMobile();
  const side = isMobile ? "bottom" : "right";
  const isBottom = side === "bottom";
  const formId = useId();
  const sheetCopy = copy.aum.sheet;
  const [showBreakdown, setShowBreakdown] = useState(() =>
    draftHasBreakdown(draft),
  );
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (open && !wasOpenRef.current) {
      setShowBreakdown(draftHasBreakdown(draft));
    }
    wasOpenRef.current = open;
  }, [open, draft]);

  const breakdownSum = useMemo(() => {
    const parts = [
      parseOptionalAmount(draft.stocksEur),
      parseOptionalAmount(draft.btcEur),
      parseOptionalAmount(draft.cashEur),
      parseOptionalAmount(draft.taxRefundEur),
    ].filter((value) => value != null) as number[];
    if (parts.length === 0) return null;
    return parts.reduce((sum, value) => sum + value, 0);
  }, [draft]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={side}
        dismiss="drag"
        className={cn(
          "captain-sheet captain-trade-sheet flex w-full flex-col gap-0 overflow-hidden overscroll-y-contain border-l border-[var(--captain-gold)]/15 bg-card p-0",
          isBottom && "max-h-[min(92dvh,720px)]",
          isBottom && "rounded-t-[1.25rem] border-b-0",
        )}
        style={{
          paddingBottom: isBottom
            ? "env(safe-area-inset-bottom, 0px)"
            : undefined,
        }}
        aria-labelledby="year-end-aum-sheet-title"
      >
        <SheetHeader className="shrink-0 space-y-1 border-b border-border/30 px-6 py-5 pr-12 text-left md:px-7">
          <p className="captain-type-label text-[var(--captain-gold-dim)]">
            {sheetCopy.eyebrow}
          </p>
          <SheetTitle
            id="year-end-aum-sheet-title"
            className="text-balance font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg"
          >
            {title}
          </SheetTitle>
          <SheetDescription className="captain-type-meta text-pretty leading-relaxed text-muted-foreground">
            {sheetCopy.description}
          </SheetDescription>
        </SheetHeader>

        {prefillHint || leftOutNote ? (
          <div className="captain-type-meta shrink-0 border-b border-border/30 px-6 py-3 leading-relaxed text-muted-foreground md:px-7">
            {prefillHint ? <p>{prefillHint}</p> : null}
            {leftOutNote ? (
              <p
                className={prefillHint ? "mt-1" : undefined}
                data-testid="year-end-left-out"
              >
                {leftOutNote}
              </p>
            ) : null}
          </div>
        ) : null}

        <form
          id={formId}
          className="flex min-h-0 flex-1 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            onSave();
          }}
        >
          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-6 py-5 md:px-7">
            <section
              className="space-y-3 rounded-[calc(var(--radius)*1.1)] border border-border/50 bg-card/30 px-4 py-3.5"
              aria-labelledby={`${formId}-period-heading`}
            >
              <h3
                id={`${formId}-period-heading`}
                className="budget-form-label text-xs font-semibold uppercase tracking-[0.16em]"
              >
                {sheetCopy.periodSection}
              </h3>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="year-end-year" className="budget-form-label">
                    {copy.common.year}
                  </Label>
                  <Input
                    id="year-end-year"
                    name="year"
                    className="budget-form-input font-mono tabular-nums"
                    type="text"
                    inputMode="numeric"
                    autoComplete="off"
                    spellCheck={false}
                    value={draft.year}
                    disabled={yearLocked || saving}
                    onChange={(event) =>
                      onDraftChange({ ...draft, year: event.target.value })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="year-end-date" className="budget-form-label">
                    {sheetCopy.asOfDate}
                  </Label>
                  <LocaleDateInput
                    id="year-end-date"
                    value={draft.asOfDate}
                    disabled={saving}
                    onChange={(asOfDate) =>
                      onDraftChange({ ...draft, asOfDate })
                    }
                    className="budget-form-input captain-touch w-full rounded-md border border-input px-3"
                  />
                </div>
              </div>
            </section>

            <section
              className="space-y-2 rounded-[calc(var(--radius)*1.1)] border border-[var(--captain-gold)]/25 bg-[var(--captain-gold)]/[0.05] px-4 py-3.5"
              aria-labelledby={`${formId}-total-heading`}
            >
              <MoneyAmountField
                id="year-end-aum"
                name="totalAum"
                labelId={`${formId}-total-heading`}
                label={sheetCopy.totalAumEur}
                showCurrencyInLabel={false}
                currencyCode="EUR"
                currencySymbol="€"
                labelClassName="budget-form-label text-foreground"
                trimTrailingZeros
                placeholder="0"
                value={draft.totalAum}
                disabled={saving}
                onChange={(totalAum) => onDraftChange({ ...draft, totalAum })}
              />
            </section>

            <details
              className="group border-t border-border/40 pt-1"
              open={showBreakdown}
              onToggle={(event) =>
                setShowBreakdown((event.target as HTMLDetailsElement).open)
              }
            >
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 py-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35 [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-1.5">
                  <ChevronDown
                    className="size-3.5 shrink-0 transition-transform group-open:rotate-180"
                    aria-hidden
                  />
                  {sheetCopy.breakdownSection}
                </span>
                <span className="text-xs font-normal uppercase tracking-[0.14em] text-muted-foreground/80">
                  {copy.common.optional}
                </span>
              </summary>
              <div className="space-y-3 pb-1 pt-2">
                <p className="budget-form-hint">{sheetCopy.breakdownHint}</p>
                <div className="grid grid-cols-2 gap-3">
                  <MoneyAmountField
                    id="year-end-stocks"
                    name="stocksEur"
                    label={sheetCopy.stocksEur}
                    showCurrencyInLabel={false}
                    trimTrailingZeros
                    placeholder="—"
                    value={draft.stocksEur}
                    disabled={saving}
                    onChange={(stocksEur) =>
                      onDraftChange({ ...draft, stocksEur })
                    }
                  />
                  <MoneyAmountField
                    id="year-end-btc-amount"
                    name="btcEur"
                    label={sheetCopy.btcEur}
                    showCurrencyInLabel={false}
                    trimTrailingZeros
                    placeholder="—"
                    value={draft.btcEur}
                    disabled={saving}
                    onChange={(btcEur) => onDraftChange({ ...draft, btcEur })}
                  />
                  <MoneyAmountField
                    id="year-end-cash"
                    name="cashEur"
                    label={cashLabel}
                    showCurrencyInLabel={false}
                    trimTrailingZeros
                    placeholder="—"
                    value={draft.cashEur}
                    disabled={saving}
                    onChange={(cashEur) => onDraftChange({ ...draft, cashEur })}
                  />
                  <MoneyAmountField
                    id="year-end-tax"
                    name="taxRefundEur"
                    label={sheetCopy.taxRefundEur}
                    showCurrencyInLabel={false}
                    trimTrailingZeros
                    placeholder="—"
                    value={draft.taxRefundEur}
                    disabled={saving}
                    onChange={(taxRefundEur) =>
                      onDraftChange({ ...draft, taxRefundEur })
                    }
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="year-end-btc" className="budget-form-label">
                    {sheetCopy.btcWeightPct}
                  </Label>
                  <GermanNumberInput
                    id="year-end-btc"
                    name="btcWeightPct"
                    className="budget-form-input font-mono tabular-nums"
                    maxFractionDigits={1}
                    trimTrailingZeros
                    grouping={false}
                    autoComplete="off"
                    spellCheck={false}
                    placeholder={sheetCopy.btcWeightPlaceholder}
                    value={draft.btcWeightPct}
                    disabled={saving}
                    onChange={(btcWeightPct) =>
                      onDraftChange({ ...draft, btcWeightPct })
                    }
                  />
                </div>
                {breakdownSum != null ? (
                  <p className="captain-type-meta font-mono tabular-nums text-muted-foreground">
                    {sheetCopy.breakdownSum(money(breakdownSum, false))}
                  </p>
                ) : null}
              </div>
            </details>

            <div className="space-y-1.5">
              <Label htmlFor="year-end-notes" className="budget-form-label">
                {sheetCopy.notes}
                <span className="ml-1.5 font-normal text-muted-foreground/80">
                  ({copy.common.optional})
                </span>
              </Label>
              <Textarea
                id="year-end-notes"
                name="notes"
                className="budget-form-textarea min-h-[4.5rem] resize-y"
                value={draft.notes}
                disabled={saving}
                autoComplete="off"
                placeholder={sheetCopy.notesPlaceholder}
                onChange={(event) =>
                  onDraftChange({ ...draft, notes: event.target.value })
                }
              />
            </div>

            {lastSavedLabel ? (
              <p className="captain-type-meta text-muted-foreground/80">
                {lastSavedLabel}
              </p>
            ) : null}
          </div>

          <SheetFooter className="shrink-0 flex-col gap-2 border-t border-border/50 px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:flex-col">
            <CaptainDecisionRow>
              <Button
                type="button"
                variant="outline"
                className={cn(
                  "captain-touch w-full",
                  CAPTAIN_TOOLBAR_CONTROL_CLASS,
                )}
                disabled={saving}
                onClick={() => onOpenChange(false)}
              >
                {sheetCopy.cancel}
              </Button>
              <Button
                variant="gold"
                type="submit"
                form={formId}
                className={cn(
                  "captain-touch w-full gap-1.5 font-medium",
                  CAPTAIN_TOOLBAR_CONTROL_CLASS,
                  "captain-bg-gold captain-bg-gold-hover captain-text-on-gold",
                )}
                disabled={saving}
                aria-busy={saving}
              >
                {saving ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden />
                    {sheetCopy.saving}
                  </>
                ) : (
                  <>
                    <Check className="size-4" aria-hidden />
                    {copy.common.confirmSave}
                  </>
                )}
              </Button>
            </CaptainDecisionRow>
          </SheetFooter>
        </form>
      </SheetContent>
    </Sheet>
  );
}
