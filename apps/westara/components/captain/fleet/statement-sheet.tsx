"use client";

import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetFooterSplit,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainDeleteButton } from "@/components/captain/captain-delete-button";
import { StatementSheetCreateForm } from "@/components/captain/fleet/statement-sheet-create-form";
import { StatementSheetDetailsTab } from "@/components/captain/fleet/statement-sheet-details-tab";
import { StatementSheetReportsTab } from "@/components/captain/fleet/statement-sheet-reports-tab";
import {
  defaultNextReportDate,
  type ReportEditorState,
  type StatementFormFields,
  type StatementSheetTab,
  type StatementSheetTarget,
  statementMoneyText,
  statementSheetFieldIds,
} from "@/components/captain/fleet/statement-sheet-shared";
import { Button } from "@/components/ui/button";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { isStatementBookDepot } from "@/lib/captain/accounts/accounts-settings-shared";
import { formatDate, formatMoney } from "@/lib/captain/core/formatters";
import {
  parseGermanMoneyInput,
  parseGermanNumberInput,
  parseGermanPriceInput,
} from "@/lib/captain/core/number-input-shared";
import type { FleetAccount } from "@/lib/captain/fleet/fleet-shared";
import {
  createStatementEntry,
  deleteStatementFund,
  deleteStatementStrategy,
  deleteStatementStrategyMark,
  updateStatementFund,
  updateStatementStrategy,
} from "@/lib/captain/statements/statement-client";
import {
  parseStatementDecimal,
  parseStatementMix,
  previousMonthEndIso,
  resolveStatementNav,
  type StatementCadence,
  type StatementMarkPoint,
  statementKennungParts,
  statementMarksWithDeltas,
  statementSharesAreFund,
  statementTodayIso,
} from "@/lib/captain/statements/statement-shared";
import { cn } from "@/lib/utils";

export type {
  StatementReportMode,
  StatementSheetTab,
  StatementSheetTarget,
} from "@/components/captain/fleet/statement-sheet-shared";

type StatementSheetProps = {
  open: boolean;
  target: StatementSheetTarget | null;
  accounts: FleetAccount[];
  baseCurrency: string;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
};

export function StatementSheet({
  open,
  target,
  accounts,
  baseCurrency,
  onOpenChange,
  onSaved,
}: StatementSheetProps) {
  const t = useTranslations("fleet");
  const formatLocale = useFormatLocale();
  const fieldPrefix = useId();
  const formId = `${fieldPrefix}-form`;
  const line = target?.mode === "line" ? target.line : null;
  const creating = target?.mode === "create";
  const launchedFromAddReport =
    target?.mode === "line" && target.initialReportMode === "new";
  const depots = accounts.filter((account) => isStatementBookDepot(account));
  const lockedAccountId =
    target?.mode === "create" &&
    target.accountId &&
    depots.some((account) => account.id === target.accountId)
      ? target.accountId
      : (line?.accountId ?? null);

  const [tab, setTab] = useState<StatementSheetTab>(
    target?.mode === "line" ? (target.initialTab ?? "reports") : "reports",
  );
  const [reportEditor, setReportEditor] = useState<ReportEditorState>(
    launchedFromAddReport ? { kind: "new" } : { kind: "closed" },
  );
  const [lastSavedAsOf, setLastSavedAsOf] = useState<string | null>(null);
  const [fundStand, setFundStand] = useState<{
    valueNative: number;
    asOf: string | null;
  } | null>(
    line?.kind === "fund"
      ? { valueNative: line.valueNative, asOf: line.asOf }
      : null,
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** What the delete dialog asks about: the position or one of its reports. */
  const [removing, setRemoving] = useState<
    { kind: "position" } | { kind: "report"; mark: StatementMarkPoint } | null
  >(null);
  const [accountId, setAccountId] = useState(
    target?.mode === "create"
      ? (lockedAccountId ?? depots[0]?.id ?? "")
      : (line?.accountId ?? ""),
  );
  const [newDepot, setNewDepot] = useState("");
  const [manager, setManager] = useState(line?.managerLabel ?? "");
  const [name, setName] = useState(
    line?.name ?? (target?.mode === "create" ? (target.defaultName ?? "") : ""),
  );
  const [kennung, setKennung] = useState(line?.kennung ?? "");
  const [shares, setShares] = useState(
    line?.quantity != null ? String(line.quantity) : "",
  );
  const [nav, setNav] = useState(line?.nav != null ? String(line.nav) : "");
  const [cost, setCost] = useState(statementMoneyText(line?.costBasisNative));
  const [cadence, setCadence] = useState<StatementCadence>(
    line?.cadence ?? "monthly",
  );
  const [notes, setNotes] = useState(line?.notes ?? "");
  const [marks, setMarks] = useState<StatementMarkPoint[]>(line?.marks ?? []);
  const [valueTouched, setValueTouched] = useState(false);
  const [navTouched, setNavTouched] = useState(false);
  const [sharesTouched, setSharesTouched] = useState(false);
  const [costTouched, setCostTouched] = useState(false);
  const [value, setValue] = useState(
    line?.kind === "fund" ? statementMoneyText(line.valueNative) : "",
  );
  const [asOf, setAsOf] = useState(
    line?.kind === "sleeve"
      ? defaultNextReportDate(line.asOf)
      : (line?.asOf ?? previousMonthEndIso(statementTodayIso())),
  );
  const [equity, setEquity] = useState(
    line?.equityPct != null ? String(line.equityPct) : "",
  );
  const [bond, setBond] = useState(
    line?.bondPct != null ? String(line.bondPct) : "",
  );
  const [other, setOther] = useState(
    line?.otherPct != null ? String(line.otherPct) : "",
  );

  const hasOptionalBreakdown = Boolean(
    line?.kind === "fund" ||
      line?.quantity != null ||
      line?.nav != null ||
      line?.equityPct != null ||
      line?.bondPct != null ||
      line?.otherPct != null,
  );
  const [advancedOpen, setAdvancedOpen] = useState(hasOptionalBreakdown);
  const [createMoreOpen, setCreateMoreOpen] = useState(false);

  const shareCount = parseGermanNumberInput(shares);
  const sharePrice = parseGermanPriceInput(nav);
  const product =
    shareCount != null && sharePrice != null && shareCount > 0 && sharePrice > 0
      ? shareCount * sharePrice
      : null;
  const displayValue =
    creating && !valueTouched && product != null
      ? statementMoneyText(product)
      : value;

  const marksWithDeltas = statementMarksWithDeltas(marks);
  const latestMark = marksWithDeltas[0] ?? null;

  function openNewReportEditor() {
    setAsOf(
      defaultNextReportDate(latestMark?.asOf ?? fundStand?.asOf ?? line?.asOf),
    );
    setValue(
      line?.kind === "fund"
        ? statementMoneyText(fundStand?.valueNative ?? line.valueNative)
        : "",
    );
    setValueTouched(false);
    setLastSavedAsOf(null);
    setError(null);
    setReportEditor({ kind: "new" });
  }

  function openEditReportEditor(mark: StatementMarkPoint) {
    setAsOf(mark.asOf);
    setValue(statementMoneyText(mark.valueNative));
    setValueTouched(true);
    setLastSavedAsOf(null);
    setError(null);
    setReportEditor({ kind: "edit", asOf: mark.asOf });
  }

  function closeReportEditor() {
    setError(null);
    setReportEditor({ kind: "closed" });
  }

  async function onRemoveMark(markAsOf: string) {
    if (line?.kind !== "sleeve" || marks.length <= 1) return;
    setBusy(true);
    setError(null);
    const result = await deleteStatementStrategyMark(line.id, markAsOf);
    setBusy(false);
    setRemoving(null);
    if (!result.ok) {
      setError(result.error ?? t("statement.removeReport"));
      return;
    }
    const nextMarks = result.data.sleeve.marks;
    setMarks(nextMarks);
    if (reportEditor.kind === "edit" && reportEditor.asOf === markAsOf) {
      setReportEditor({ kind: "closed" });
    }
    onSaved();
  }

  async function onSubmit() {
    if (!target) return;
    if (!creating && tab === "reports" && reportEditor.kind === "closed") {
      return;
    }
    setBusy(true);
    setError(null);
    const asOfValue = asOf || previousMonthEndIso(statementTodayIso());
    const parts = statementKennungParts(kennung);
    const asFund =
      line?.kind === "fund" || statementSharesAreFund(kennung, shareCount);

    if (!name.trim()) {
      setBusy(false);
      if (line) setTab("details");
      setError(t("statement.nameRequired"));
      return;
    }
    if (creating && !lockedAccountId && !accountId && !newDepot.trim()) {
      setBusy(false);
      setError(t("statement.depotRequired"));
      return;
    }

    const mix = asFund
      ? { ok: true as const, mix: null }
      : parseStatementMix({
          equityPct: parseStatementDecimal(equity),
          bondPct: parseStatementDecimal(bond),
          otherPct: parseStatementDecimal(other),
        });
    if (!mix.ok) {
      setBusy(false);
      if (line) {
        setTab("details");
        setAdvancedOpen(true);
      } else {
        setCreateMoreOpen(true);
      }
      setError(t("statement.mixInvalid"));
      return;
    }

    const costTrimmed = cost.trim();
    const costTotal = parseGermanMoneyInput(costTrimmed);
    if (costTrimmed && (costTotal == null || !(costTotal > 0))) {
      setBusy(false);
      if (line) setTab("details");
      else setCreateMoreOpen(true);
      setError(t("statement.costTotal"));
      return;
    }

    // Strategy sleeve — saving Details updates metadata only without touching marks.
    if (line?.kind === "sleeve" && tab === "details" && !asFund) {
      const result = await updateStatementStrategy(line.id, {
        label: name.trim(),
        externalRef: kennung.trim() || null,
        managerLabel: manager.trim() || null,
        costBasis: costTotal,
        cadence,
        notes: notes.trim() || null,
        equityPct: mix.mix?.equityPct ?? null,
        bondPct: mix.mix?.bondPct ?? null,
        otherPct: mix.mix?.otherPct ?? null,
      });
      setBusy(false);
      if (!result.ok) {
        setError(result.error ?? t("statement.title"));
        return;
      }
      onSaved();
      onOpenChange(false);
      return;
    }

    const fallbackAmount =
      line?.kind === "sleeve" && asFund
        ? (latestMark?.valueNative ?? line.valueNative)
        : null;
    // Only an empty field falls back. An unreadable entry is an error.
    const typedValue = displayValue.trim() !== "";
    const amount = typedValue
      ? parseGermanMoneyInput(displayValue)
      : fallbackAmount;
    if (amount == null || !(amount > 0)) {
      setBusy(false);
      if (line) {
        setTab("reports");
        if (typedValue && reportEditor.kind === "closed") {
          setReportEditor({ kind: "new" });
        }
      }
      setError(t("statement.value"));
      return;
    }

    const effectiveAsOf =
      line?.kind === "sleeve" && tab === "details" && asFund
        ? (latestMark?.asOf ?? line.asOf ?? asOfValue)
        : asOfValue;

    const saveFund = async (input: {
      holdingId?: string;
      quantity: number;
      nav: number;
      replaceStrategyId?: string;
    }) => {
      const costPerShare =
        costTotal != null && costTotal > 0 && input.quantity > 0
          ? costTotal / input.quantity
          : undefined;
      if (input.holdingId) {
        return updateStatementFund(input.holdingId, {
          name: name.trim(),
          quantity: input.quantity,
          nav: input.nav,
          ...(costTouched && costPerShare != null ? { costPerShare } : {}),
          asOf: effectiveAsOf,
        });
      }
      return createStatementEntry({
        kind: "fund",
        accountId: line?.accountId || accountId || undefined,
        accountName:
          line || accountId ? undefined : newDepot.trim() || undefined,
        managerLabel: manager.trim() || undefined,
        isin: parts.isin,
        wkn: parts.wkn,
        name: name.trim(),
        quantity: input.quantity,
        nav: input.nav,
        costPerShare,
        asOf: effectiveAsOf,
        ...(input.replaceStrategyId
          ? { replaceStrategyId: input.replaceStrategyId }
          : {}),
      });
    };

    const price = resolveStatementNav({
      sharePrice,
      shareCount,
      amount,
      navTouched,
      valueTouched,
    });
    const depotFields = {
      accountId: line?.accountId || accountId || undefined,
      accountName: line || accountId ? undefined : newDepot.trim() || undefined,
      managerLabel: manager.trim() || undefined,
    };

    if (line?.kind === "sleeve" && !asFund) {
      const movingReportDate =
        reportEditor.kind === "edit" && reportEditor.asOf !== asOfValue;
      const updated = await updateStatementStrategy(line.id, {
        value: amount,
        asOf: asOfValue,
        ...(movingReportDate ? { previousAsOf: reportEditor.asOf } : {}),
      });
      setBusy(false);
      if (!updated.ok) {
        setError(updated.error ?? t("statement.title"));
        return;
      }
      setMarks(updated.data.sleeve.marks);
      setLastSavedAsOf(asOfValue);
      setReportEditor({ kind: "closed" });
      onSaved();
      return;
    }

    let result: { ok: boolean; error?: string };
    if (line?.kind === "fund" || (line?.kind === "sleeve" && asFund)) {
      const quantity =
        sharesTouched && shareCount != null
          ? shareCount
          : (line.quantity ?? shareCount);
      if (
        quantity == null ||
        price == null ||
        !(price > 0) ||
        !(quantity > 0) ||
        (!parts.isin && !parts.wkn && line.kind === "sleeve")
      ) {
        setBusy(false);
        setTab("details");
        setAdvancedOpen(true);
        setError(t("statement.nav"));
        return;
      }
      result = await saveFund({
        holdingId: line.kind === "fund" ? line.id : undefined,
        quantity,
        nav: price,
        replaceStrategyId: line.kind === "sleeve" ? line.id : undefined,
      });
    } else if (asFund && price != null && shareCount != null) {
      result = await saveFund({
        quantity: shareCount,
        nav: price,
      });
    } else {
      result = await createStatementEntry({
        kind: "strategy",
        ...depotFields,
        label: name.trim(),
        value: amount,
        asOf: asOfValue,
        externalRef: kennung.trim() || undefined,
        costBasis: costTotal ?? undefined,
        cadence,
        notes: notes.trim() || undefined,
        ...(mix.mix
          ? {
              equityPct: mix.mix.equityPct,
              bondPct: mix.mix.bondPct,
              otherPct: mix.mix.otherPct,
            }
          : {}),
      });
    }
    setBusy(false);
    if (!result.ok) {
      setError(result.error ?? t("statement.title"));
      return;
    }
    onSaved();
    if (line?.kind === "fund" && tab === "reports") {
      setFundStand({ valueNative: amount, asOf: asOfValue });
      setLastSavedAsOf(asOfValue);
      setReportEditor({ kind: "closed" });
      return;
    }
    onOpenChange(false);
  }

  async function onDelete() {
    if (!line) return;
    setBusy(true);
    setError(null);
    const result =
      line.kind === "fund"
        ? await deleteStatementFund(line.id)
        : await deleteStatementStrategy(line.id);
    setBusy(false);
    setRemoving(null);
    if (!result.ok) {
      setError(result.error ?? t("statement.remove"));
      return;
    }
    onSaved();
    onOpenChange(false);
  }

  const valueCurrency = (
    line?.currency ||
    accounts.find((account) => account.id === (accountId || lockedAccountId))
      ?.nativeCurrency ||
    baseCurrency
  )
    .trim()
    .toUpperCase();
  const showDepot = creating && !lockedAccountId;
  const isStrategy =
    line?.kind === "sleeve" ||
    (creating && !statementSharesAreFund(kennung, shareCount));
  const showMix = isStrategy && !statementSharesAreFund(kennung, shareCount);
  const currentStandValue =
    line?.kind === "fund"
      ? (fundStand?.valueNative ?? line.valueNative)
      : (latestMark?.valueNative ?? line?.valueNative ?? null);
  const currentStandDate =
    line?.kind === "fund"
      ? (fundStand?.asOf ?? line.asOf)
      : (latestMark?.asOf ?? line?.asOf ?? null);

  const headerSubtitle = creating ? (
    t("statement.intro")
  ) : line ? (
    <span className="inline-flex flex-wrap items-center gap-x-1.5">
      <span>{line.accountName}</span>
      {currentStandValue != null ? (
        <>
          <span aria-hidden>·</span>
          <FormattedAmount
            text={formatMoney(
              currentStandValue,
              valueCurrency,
              true,
              formatLocale,
            )}
          />
        </>
      ) : null}
      {currentStandDate ? (
        <>
          <span aria-hidden>·</span>
          <FormattedDate text={formatDate(currentStandDate, formatLocale)} />
        </>
      ) : null}
    </span>
  ) : null;

  const isReportsTab = !creating && tab === "reports";
  const hasInlineReportEditor = isReportsTab && reportEditor.kind !== "closed";

  const submitLabel = creating
    ? t("statement.save")
    : t("statement.saveDetails");

  const ids = statementSheetFieldIds(fieldPrefix);
  const fields: StatementFormFields = {
    ids,
    valueCurrency,
    isStrategy,
    showMix,
    name,
    setName,
    manager,
    setManager,
    kennung,
    setKennung,
    cost,
    setCost,
    setCostTouched,
    cadence,
    setCadence,
    notes,
    setNotes,
    equity,
    setEquity,
    bond,
    setBond,
    other,
    setOther,
    shares,
    setShares,
    setSharesTouched,
    nav,
    setNav,
    setNavTouched,
  };

  return (
    <BudgetSheet open={open} onOpenChange={onOpenChange}>
      <BudgetSheetHeader
        title={line ? line.name : t("statement.menu")}
        subtitle={headerSubtitle}
        className={line ? "border-b-0 pb-3 md:pb-3" : undefined}
      />

      {line ? (
        <div
          role="tablist"
          aria-label={line.name}
          data-testid="statement-sheet-tabs"
          className="flex shrink-0 gap-6 border-b border-border/40 px-6 md:px-7"
        >
          <button
            type="button"
            role="tab"
            aria-selected={tab === "reports"}
            data-testid="statement-tab-reports"
            className={cn(
              "captain-focus-ring relative -mb-px inline-flex min-h-11 items-center gap-1.5 border-b-2 px-0.5 text-sm font-medium transition-colors md:min-h-10",
              tab === "reports"
                ? "border-[var(--captain-gold)] text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
            onClick={() => {
              setRemoving(null);
              setError(null);
              setTab("reports");
            }}
          >
            <span>{t("statement.reports")}</span>
            {line.kind === "sleeve" && marksWithDeltas.length > 0 ? (
              <span className="text-xs tabular-nums text-muted-foreground">
                {marksWithDeltas.length}
              </span>
            ) : null}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "details"}
            data-testid="statement-tab-details"
            className={cn(
              "captain-focus-ring relative -mb-px inline-flex min-h-11 items-center border-b-2 px-0.5 text-sm font-medium transition-colors md:min-h-10",
              tab === "details"
                ? "border-[var(--captain-gold)] text-foreground"
                : "border-transparent text-muted-foreground hover:text-foreground",
            )}
            onClick={() => {
              setRemoving(null);
              setError(null);
              setLastSavedAsOf(null);
              setReportEditor({ kind: "closed" });
              setTab("details");
            }}
          >
            {t("statement.details")}
          </button>
        </div>
      ) : null}

      <BudgetSheetBody>
        <form
          id={formId}
          className="budget-form-stack"
          onSubmit={(event) => {
            event.preventDefault();
            void onSubmit();
          }}
        >
          {creating ? (
            <StatementSheetCreateForm
              fields={fields}
              depots={depots}
              showDepot={showDepot}
              accountId={accountId}
              setAccountId={setAccountId}
              newDepot={newDepot}
              setNewDepot={setNewDepot}
              asOf={asOf}
              setAsOf={setAsOf}
              displayValue={displayValue}
              setValue={setValue}
              setValueTouched={setValueTouched}
              createMoreOpen={createMoreOpen}
              setCreateMoreOpen={setCreateMoreOpen}
            />
          ) : tab === "reports" ? (
            <StatementSheetReportsTab
              ids={ids}
              line={line}
              reportEditor={reportEditor}
              marksWithDeltas={marksWithDeltas}
              lastSavedAsOf={lastSavedAsOf}
              fundStand={fundStand}
              valueCurrency={valueCurrency}
              asOf={asOf}
              setAsOf={setAsOf}
              displayValue={displayValue}
              setValue={setValue}
              setValueTouched={setValueTouched}
              error={error}
              busy={busy}
              openNewReportEditor={openNewReportEditor}
              openEditReportEditor={openEditReportEditor}
              closeReportEditor={closeReportEditor}
              onRemoveMark={(mark) => setRemoving({ kind: "report", mark })}
            />
          ) : (
            <StatementSheetDetailsTab
              fields={fields}
              line={line}
              advancedOpen={advancedOpen}
              setAdvancedOpen={setAdvancedOpen}
            />
          )}

          {error && !hasInlineReportEditor ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
        </form>
      </BudgetSheetBody>

      <BudgetSheetFooter>
        {isReportsTab ? (
          <Button
            type="button"
            variant="outline"
            className="captain-touch h-11 min-h-11 w-full sm:h-10 sm:min-h-10"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {t("statement.close")}
          </Button>
        ) : (
          <>
            {line ? (
              <CaptainDeleteButton
                disabled={busy}
                onClick={() => setRemoving({ kind: "position" })}
              >
                {t("statement.remove")}
              </CaptainDeleteButton>
            ) : null}
            <BudgetSheetFooterSplit
              cancelLabel={t("statement.cancel")}
              onCancel={() => onOpenChange(false)}
              submitLabel={submitLabel}
              saving={busy}
              formId={formId}
            />
          </>
        )}
      </BudgetSheetFooter>

      <CaptainConfirmDialog
        open={line != null && removing != null}
        onOpenChange={(next) => {
          if (!next) setRemoving(null);
        }}
        title={
          removing?.kind === "report"
            ? t("statement.removeReport")
            : t("statement.confirmRemove")
        }
        description={
          removing?.kind === "report" ? (
            <>
              <FormattedDate
                text={formatDate(removing.mark.asOf, formatLocale)}
              />
              {" · "}
              <FormattedAmount
                text={formatMoney(
                  removing.mark.valueNative,
                  valueCurrency,
                  true,
                  formatLocale,
                )}
              />
            </>
          ) : line ? (
            `${line.name} · ${line.accountName}`
          ) : null
        }
        confirmLabel={t("statement.remove")}
        variant="destructive"
        loading={busy}
        onConfirm={() =>
          removing?.kind === "report"
            ? onRemoveMark(removing.mark.asOf)
            : onDelete()
        }
      />
    </BudgetSheet>
  );
}
