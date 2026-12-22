"use client";

import { Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { useTranslations } from "next-intl";

import {
  DATE_CLASS,
  INPUT_CLASS,
  LABEL_CLASS,
} from "@/components/captain/fleet/statement-select";
import type {
  ReportEditorState,
  StatementSheetFieldIds,
} from "@/components/captain/fleet/statement-sheet-shared";
import { Button } from "@/components/ui/button";
import {
  FormattedAmount,
  FormattedDate,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  formatDate,
  formatMoney,
  formatSignedMoney,
  formatSignedPct,
} from "@/lib/captain/core/formatters";
import { fleetPnlClass } from "@/lib/captain/fleet/fleet-shared";
import type {
  StatementLine,
  StatementMarkPoint,
  StatementMarkWithDelta,
} from "@/lib/captain/statements/statement-shared";
import { cn } from "@/lib/utils";

/** Reports tab body of the statement sheet form (existing line). */
export function StatementSheetReportsTab({
  ids,
  line,
  reportEditor,
  marksWithDeltas,
  lastSavedAsOf,
  fundStand,
  valueCurrency,
  valuePlaceholder,
  asOf,
  setAsOf,
  displayValue,
  setValue,
  setValueTouched,
  error,
  busy,
  openNewReportEditor,
  openEditReportEditor,
  closeReportEditor,
  onRemoveMark,
}: {
  ids: StatementSheetFieldIds;
  line: StatementLine | null;
  reportEditor: ReportEditorState;
  marksWithDeltas: readonly StatementMarkWithDelta[];
  lastSavedAsOf: string | null;
  fundStand: { valueNative: number; asOf: string | null } | null;
  valueCurrency: string;
  valuePlaceholder: string | undefined;
  asOf: string;
  setAsOf: (value: string) => void;
  displayValue: string;
  setValue: (value: string) => void;
  setValueTouched: (value: boolean) => void;
  error: string | null;
  busy: boolean;
  openNewReportEditor: () => void;
  openEditReportEditor: (mark: StatementMarkPoint) => void;
  closeReportEditor: () => void;
  onRemoveMark: (markAsOf: string) => Promise<void>;
}) {
  const t = useTranslations("fleet");
  const formatLocale = useFormatLocale();

  return (
    <>
      {reportEditor.kind === "new" ? (
        <section
          className="budget-form-section--work !mt-0 space-y-3.5 p-4"
          data-testid="statement-new-report-composer"
        >
          <h3 className="captain-type-label text-muted-foreground">
            {line?.kind === "fund"
              ? t("statement.update")
              : t("statement.addReport")}
          </h3>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="budget-form-field min-w-0">
              <Label htmlFor={ids.asOf} className={LABEL_CLASS}>
                {t("statement.asOf")}
              </Label>
              <LocaleDateInput
                id={ids.asOf}
                className={DATE_CLASS}
                value={asOf}
                onChange={setAsOf}
              />
            </div>
            <div className="budget-form-field min-w-0">
              <Label htmlFor={ids.value} className={LABEL_CLASS}>
                {t("statement.value")} ({valueCurrency})
              </Label>
              <Input
                id={ids.value}
                autoFocus
                className={cn(INPUT_CLASS, "font-mono tabular-nums")}
                inputMode="decimal"
                placeholder={valuePlaceholder}
                value={displayValue}
                onChange={(event) => {
                  setValueTouched(true);
                  setValue(event.target.value);
                }}
              />
            </div>
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex items-center justify-end gap-2 pt-0.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="captain-touch h-9 min-h-9 px-3.5"
              disabled={busy}
              onClick={closeReportEditor}
            >
              {t("statement.cancel")}
            </Button>
            <Button
              type="submit"
              variant="gold"
              size="sm"
              data-testid="statement-save-report-button"
              className="captain-touch h-9 min-h-9 gap-1.5 px-4 font-medium captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
              disabled={busy}
              aria-busy={busy}
            >
              {busy ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden />
              ) : null}
              <span>
                {line?.kind === "fund"
                  ? t("statement.update")
                  : t("statement.saveReport")}
              </span>
            </Button>
          </div>
        </section>
      ) : null}

      {line?.kind === "sleeve" && marksWithDeltas.length > 0 ? (
        <section className="space-y-2.5" data-testid="statement-reports-list">
          <div className="flex items-center justify-between gap-3">
            <h3 className="captain-type-label text-muted-foreground">
              {t("statement.reportHistory")}
            </h3>
            {reportEditor.kind !== "new" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="statement-add-report-button"
                disabled={busy}
                className="captain-touch h-8 min-h-8 gap-1.5 px-2.5 text-xs font-medium text-foreground"
                onClick={openNewReportEditor}
              >
                <Plus
                  className="size-3.5 text-[var(--captain-gold)]"
                  aria-hidden
                />
                <span>{t("statement.addReport")}</span>
              </Button>
            ) : null}
          </div>
          <ul className="-mx-3 divide-y divide-border/40 border-y border-border/40">
            {marksWithDeltas.map((mark) => {
              const isEditingRow =
                reportEditor.kind === "edit" && reportEditor.asOf === mark.asOf;
              const isJustSaved = !isEditingRow && lastSavedAsOf === mark.asOf;
              const formattedDate = formatDate(mark.asOf, formatLocale);
              const deltaText = mark.change
                ? mark.change.pct == null
                  ? formatSignedMoney(
                      mark.change.amount,
                      valueCurrency,
                      formatLocale,
                    )
                  : `${formatSignedMoney(mark.change.amount, valueCurrency, formatLocale)} (${formatSignedPct(mark.change.pct, formatLocale)})`
                : null;
              return (
                <li key={mark.asOf}>
                  {isEditingRow ? (
                    <div
                      data-testid="statement-inline-report-editor"
                      className="space-y-3.5 border-l-2 border-[var(--captain-gold)] bg-muted/25 py-4 pr-3 pl-2.5"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="captain-type-label text-muted-foreground">
                          {t("statement.editingReport")}
                          {" · "}
                          <FormattedDate text={formattedDate} />
                        </span>
                        {marksWithDeltas.length > 1 ? (
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={t("statement.removeReportAria", {
                              date: formattedDate,
                            })}
                            title={t("statement.removeReport")}
                            className="captain-focus-ring inline-flex size-8 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/40 hover:text-[var(--captain-crimson)] disabled:opacity-50"
                            onClick={() => void onRemoveMark(mark.asOf)}
                          >
                            <Trash2 className="size-4" aria-hidden />
                          </button>
                        ) : null}
                      </div>
                      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                        <div className="budget-form-field min-w-0">
                          <Label htmlFor={ids.asOf} className={LABEL_CLASS}>
                            {t("statement.asOf")}
                          </Label>
                          <LocaleDateInput
                            id={ids.asOf}
                            className={DATE_CLASS}
                            value={asOf}
                            onChange={setAsOf}
                          />
                        </div>
                        <div className="budget-form-field min-w-0">
                          <Label htmlFor={ids.value} className={LABEL_CLASS}>
                            {t("statement.value")} ({valueCurrency})
                          </Label>
                          <Input
                            id={ids.value}
                            autoFocus
                            className={cn(
                              INPUT_CLASS,
                              "font-mono tabular-nums",
                            )}
                            inputMode="decimal"
                            value={displayValue}
                            onChange={(event) => {
                              setValueTouched(true);
                              setValue(event.target.value);
                            }}
                          />
                        </div>
                      </div>
                      {error ? (
                        <p role="alert" className="text-sm text-destructive">
                          {error}
                        </p>
                      ) : null}
                      <div className="flex items-center justify-end gap-2 pt-0.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="captain-touch h-9 min-h-9 px-3.5"
                          disabled={busy}
                          onClick={closeReportEditor}
                        >
                          {t("statement.cancel")}
                        </Button>
                        <Button
                          type="submit"
                          variant="gold"
                          size="sm"
                          data-testid="statement-save-report-button"
                          className="captain-touch h-9 min-h-9 gap-1.5 px-4 font-medium captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
                          disabled={busy}
                          aria-busy={busy}
                        >
                          {busy ? (
                            <Loader2
                              className="size-3.5 animate-spin"
                              aria-hidden
                            />
                          ) : null}
                          <span>{t("statement.update")}</span>
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={cn(
                        "flex items-center transition-colors",
                        isJustSaved
                          ? "border-l-2 border-[var(--captain-gold)] bg-[var(--captain-gold)]/[0.08]"
                          : "border-l-2 border-transparent",
                      )}
                    >
                      <button
                        type="button"
                        className={cn(
                          "group captain-focus-ring flex min-h-12 flex-1 items-center justify-between gap-3 py-3 pl-2.5 text-left transition-colors hover:bg-muted/25",
                          marksWithDeltas.length > 1 ? "pr-1" : "pr-3",
                        )}
                        onClick={() => openEditReportEditor(mark)}
                      >
                        <span className="min-w-0 space-y-0.5">
                          <span className="block font-mono text-sm font-medium tabular-nums text-foreground">
                            <FormattedDate text={formattedDate} />
                          </span>
                          {deltaText && mark.change ? (
                            <span
                              className={cn(
                                "captain-type-meta block font-mono tabular-nums",
                                fleetPnlClass(mark.change.amount),
                              )}
                            >
                              <FormattedNumericText text={deltaText} />
                            </span>
                          ) : null}
                        </span>
                        <span className="flex shrink-0 items-center gap-2.5">
                          <span className="font-mono text-sm font-medium tabular-nums text-foreground">
                            <FormattedAmount
                              text={formatMoney(
                                mark.valueNative,
                                valueCurrency,
                                true,
                                formatLocale,
                              )}
                            />
                          </span>
                          <Pencil
                            className="size-3.5 text-muted-foreground/45 transition-colors group-hover:text-foreground"
                            aria-hidden
                          />
                        </span>
                      </button>
                      {marksWithDeltas.length > 1 ? (
                        <button
                          type="button"
                          disabled={busy}
                          aria-label={t("statement.removeReportAria", {
                            date: formattedDate,
                          })}
                          title={t("statement.removeReport")}
                          className="captain-focus-ring mr-1.5 inline-flex size-9 shrink-0 items-center justify-center rounded-md text-muted-foreground/60 transition-colors hover:bg-muted/40 hover:text-[var(--captain-crimson)] disabled:opacity-50"
                          onClick={() => void onRemoveMark(mark.asOf)}
                        >
                          <Trash2 className="size-4" aria-hidden />
                        </button>
                      ) : null}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ) : line?.kind === "fund" ? (
        <section className="space-y-2.5" data-testid="statement-reports-list">
          <div className="flex items-center justify-between gap-3">
            <h3 className="captain-type-label text-muted-foreground">
              {t("statement.reportHistory")}
            </h3>
            {reportEditor.kind !== "new" ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                data-testid="statement-add-report-button"
                disabled={busy}
                className="captain-touch h-8 min-h-8 gap-1.5 px-2.5 text-xs font-medium text-foreground"
                onClick={openNewReportEditor}
              >
                <Plus
                  className="size-3.5 text-[var(--captain-gold)]"
                  aria-hidden
                />
                <span>{t("statement.update")}</span>
              </Button>
            ) : null}
          </div>
          <div className="-mx-3 border-y border-border/40">
            <button
              type="button"
              className={cn(
                "group captain-focus-ring flex min-h-12 w-full items-center justify-between gap-3 py-3 pr-3 pl-2.5 text-left transition-colors hover:bg-muted/25",
                lastSavedAsOf === (fundStand?.asOf ?? line.asOf)
                  ? "border-l-2 border-[var(--captain-gold)] bg-[var(--captain-gold)]/[0.08]"
                  : "border-l-2 border-transparent",
              )}
              onClick={openNewReportEditor}
            >
              <span className="font-mono text-sm font-medium tabular-nums text-foreground">
                <FormattedDate
                  text={formatDate(fundStand?.asOf ?? line.asOf, formatLocale)}
                />
              </span>
              <span className="flex shrink-0 items-center gap-2.5">
                <span className="font-mono text-sm font-medium tabular-nums text-foreground">
                  <FormattedAmount
                    text={formatMoney(
                      fundStand?.valueNative ?? line.valueNative,
                      valueCurrency,
                      true,
                      formatLocale,
                    )}
                  />
                </span>
                <Pencil
                  className="size-3.5 text-muted-foreground/45 transition-colors group-hover:text-foreground"
                  aria-hidden
                />
              </span>
            </button>
          </div>
        </section>
      ) : null}
    </>
  );
}
