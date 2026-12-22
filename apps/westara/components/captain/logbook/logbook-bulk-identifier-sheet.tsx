"use client";

import { ArrowRight, Loader2 } from "lucide-react";
import { type ReactNode, useId, useMemo, useState } from "react";
import {
  AccountPicker,
  type AccountPickerOption,
} from "@/components/captain/account-picker";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { Button } from "@/components/ui/button";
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
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import { useIsMobile } from "@/hooks/use-mobile";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  buildBulkIdentifierPatch,
  buildBulkPatchFilterSummary,
  bulkIdentifierChangesAccount,
  bulkIdentifierChangesTicker,
  bulkIdentifierNameMaxLength,
  defaultBulkIdentifierFormValues,
  formatBulkIdentifierPreviewValue,
  LOGBOOK_BULK_PATCH_CONFIRM_THRESHOLD,
  LOGBOOK_EXCHANGE_MAX_LENGTH,
  type LogbookBulkIdentifierFormValues,
  summarizeFieldValues,
} from "@/lib/captain/reports/logbook-bulk-identifiers-shared";
import {
  LOGBOOK_FORM_BTN_GOLD,
  LOGBOOK_FORM_BTN_OUTLINE,
  LOGBOOK_FORM_INPUT_CLS,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import type { LogbookRow } from "@/lib/captain/reports/logbook-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

export type LogbookBulkScope = "selected" | "filtered";

type LogbookBulkIdentifierSheetProps = {
  open: boolean;
  scope: LogbookBulkScope;
  onScopeChange: (scope: LogbookBulkScope) => void;
  selectedCount: number;
  filteredCount: number;
  sampleRows: LogbookRow[];
  accounts: AccountPickerOption[];
  filterSummary: {
    accountName?: string;
    year?: string;
    query?: string;
    typeLabel?: string;
  };
  selectedIds: string[];
  listFilters: {
    query?: string;
    accountIds?: string[];
    transactionType?: string;
    transactionTypes?: string[];
    years?: number[];
  };
  onOpenChange: (open: boolean) => void;
  onApplied: (result?: { fleetRebuild?: boolean }) => void;
};

function ScopeChoice({
  name,
  checked,
  disabled = false,
  onSelect,
  title,
  hint,
}: {
  name: string;
  checked: boolean;
  disabled?: boolean;
  onSelect: () => void;
  title: string;
  hint: string;
}) {
  return (
    <label
      className={cn(
        "grid min-w-0 grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 rounded-lg border px-3.5 py-3",
        disabled
          ? "cursor-not-allowed border-border/40 bg-muted/20 opacity-60"
          : checked
            ? "cursor-pointer border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/5"
            : "cursor-pointer border-border/70 bg-card/30",
      )}
    >
      <input
        type="radio"
        name={name}
        checked={checked}
        disabled={disabled}
        onChange={onSelect}
        className="col-start-1 row-start-1 mt-0.5 size-5 shrink-0 accent-[var(--captain-gold)]"
      />
      <span className="col-start-2 row-start-1 min-w-0 self-center text-base font-medium leading-snug md:text-sm">
        {title}
      </span>
      <span className="col-start-2 row-start-2 min-w-0 whitespace-normal leading-snug captain-type-meta text-muted-foreground">
        {hint}
      </span>
    </label>
  );
}

function FieldApplyRow({
  id,
  label,
  apply,
  onApplyChange,
  applyLabel,
  children,
}: {
  id: string;
  label: string;
  apply: boolean;
  onApplyChange: (next: boolean) => void;
  applyLabel: string;
  children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "rounded-xl border px-3 py-3 transition-colors",
        apply
          ? "border-[var(--captain-gold)]/30 bg-[var(--captain-gold)]/5"
          : "border-border/70 bg-card/30",
      )}
    >
      <div className="mb-2 flex items-center justify-between gap-3">
        <Label htmlFor={id} className="text-base font-medium md:text-sm">
          {label}
        </Label>
        <label className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2.5 captain-type-meta text-muted-foreground">
          <input
            type="checkbox"
            checked={apply}
            onChange={(event) => onApplyChange(event.target.checked)}
            className="size-5 shrink-0 rounded border-border accent-[var(--captain-gold)]"
          />
          {applyLabel}
        </label>
      </div>
      {children}
    </div>
  );
}

function PreviewLine({
  label,
  before,
  after,
  active,
}: {
  label: string;
  before: string;
  after: string;
  active: boolean;
}) {
  if (!active) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 font-mono captain-type-meta">
      <span className="w-16 shrink-0 captain-type-label text-muted-foreground">
        {label}
      </span>
      <span className="tabular-nums text-muted-foreground">{before}</span>
      <ArrowRight
        className="size-3 shrink-0 text-muted-foreground"
        aria-hidden
      />
      <span className="font-medium tabular-nums text-foreground">{after}</span>
    </div>
  );
}

export function LogbookBulkIdentifierSheet({
  open,
  scope,
  onScopeChange,
  selectedCount,
  filteredCount,
  sampleRows,
  accounts,
  filterSummary,
  selectedIds,
  listFilters,
  onOpenChange,
  onApplied,
}: LogbookBulkIdentifierSheetProps) {
  const copy = useLogbookCopy();
  const isMobile = useIsMobile();
  const { toastCaptainError } = useCaptainErrorToast();
  const formatLocale = useFormatLocale();
  const formId = useId();
  const [values, setValues] = useState<LogbookBulkIdentifierFormValues>(
    defaultBulkIdentifierFormValues,
  );
  const [saving, setSaving] = useState(false);
  const [largeBatchDialogOpen, setLargeBatchDialogOpen] = useState(false);

  const targetCount = scope === "selected" ? selectedCount : filteredCount;
  const filterParts = buildBulkPatchFilterSummary(filterSummary);
  const canUseFilteredScope = filteredCount > 0;

  const previewBefore = useMemo(
    () => ({
      symbol: copy.formatBulkSummarizedValue(
        summarizeFieldValues(sampleRows, "symbol"),
      ),
      name: copy.formatBulkSummarizedValue(
        summarizeFieldValues(sampleRows, "name"),
      ),
      exchange: copy.formatBulkSummarizedValue(
        summarizeFieldValues(sampleRows, "exchange"),
      ),
      account: copy.formatBulkSummarizedValue(
        summarizeFieldValues(sampleRows, "accountId"),
      ),
    }),
    [copy, sampleRows],
  );

  const selectedAccountName = useMemo(() => {
    if (!values.accountId) return "—";
    return (
      accounts.find((account) => account.id === values.accountId)?.name ?? "—"
    );
  }, [accounts, values.accountId]);

  const built = buildBulkIdentifierPatch(values);
  const needsLargeBatchConfirm =
    targetCount > LOGBOOK_BULK_PATCH_CONFIRM_THRESHOLD;

  function patchErrorMessage() {
    if (built.ok) return null;
    return copy.bulkValidationMessage(built.code);
  }

  async function applyBulkPatch() {
    if (!built.ok) {
      toast.error(patchErrorMessage());
      return;
    }

    await withBusy(setSaving, async () => {
      try {
        const body =
          scope === "selected"
            ? {
                ids: selectedIds,
                fields: built.fields,
                patch: built.patch,
              }
            : {
                filters: {
                  query: listFilters.query,
                  accountIds: listFilters.accountIds,
                  transactionTypes: listFilters.transactionTypes,
                  years: listFilters.years,
                },
                fields: built.fields,
                patch: built.patch,
              };

        const data = await captainFetchJson<{
          updated?: number;
          fleetRebuild?: boolean;
        }>(withHouseholdPersonQuery("/api/logbook/transactions/bulk-patch"), {
          method: "POST",
          body: JSON.stringify(body),
        });

        if (!data.updated) {
          toast.error(copy.bulk.toastBulkFailed);
          return;
        }

        toast.success(copy.bulk.toastUpdated(data.updated, formatLocale), {
          description: data.fleetRebuild
            ? copy.bulk.toastFleetRebuild
            : undefined,
        });
        onApplied({ fleetRebuild: Boolean(data.fleetRebuild) });
        onOpenChange(false);
        setValues(defaultBulkIdentifierFormValues());
        setLargeBatchDialogOpen(false);
      } catch (err) {
        toastCaptainError(copy.bulk.toastFailed, err, {
          fallbackMessage: copy.form.toast.unknownError,
        });
      }
    });
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!built.ok) {
      toast.error(patchErrorMessage());
      return;
    }
    if (needsLargeBatchConfirm) {
      setLargeBatchDialogOpen(true);
      return;
    }
    await applyBulkPatch();
  }

  function handleOpenChange(nextOpen: boolean) {
    if (!nextOpen) {
      setValues(defaultBulkIdentifierFormValues());
      setLargeBatchDialogOpen(false);
    }
    onOpenChange(nextOpen);
  }

  const tickerChanges = built.ok
    ? bulkIdentifierChangesTicker(built.fields, built.patch, sampleRows)
    : false;
  const accountChanges = built.ok
    ? bulkIdentifierChangesAccount(built.fields, built.patch, sampleRows)
    : false;

  const descriptionSuffix =
    filterParts.length > 0 ? ` · ${filterParts.join(" · ")}` : "";

  return (
    <Sheet
      open={open}
      disablePointerDismissal={largeBatchDialogOpen}
      onOpenChange={handleOpenChange}
    >
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        dismiss="drag"
        className="captain-sheet captain-trade-sheet flex w-full flex-col overflow-hidden border-l border-[var(--captain-gold)]/15 bg-card p-0 sm:max-w-md"
      >
        <SheetHeader className="shrink-0 space-y-1 border-b border-border/30 px-6 pt-7 pb-5 pr-16 text-left md:px-7 md:py-5 md:pr-14">
          <p className="captain-type-label text-[var(--captain-gold-dim)]">
            {copy.bulk.eyebrow}
          </p>
          <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
            {copy.bulk.title}
          </SheetTitle>
          <SheetDescription className="captain-type-meta text-muted-foreground">
            {copy.bulkDescription(targetCount, formatLocale)}
            {descriptionSuffix}
          </SheetDescription>
        </SheetHeader>

        <form
          id={formId}
          className="flex min-h-0 flex-1 flex-col overflow-y-auto px-6 py-5 md:px-7"
          onSubmit={(event) => void handleSubmit(event)}
        >
          <fieldset className="space-y-4">
            <legend className="mb-2 captain-type-label text-muted-foreground">
              {copy.bulk.scope}
            </legend>
            <div className="grid gap-2">
              <ScopeChoice
                name={`${formId}-scope`}
                checked={scope === "selected"}
                disabled={selectedCount === 0}
                onSelect={() => onScopeChange("selected")}
                title={copy.bulk.selectedRows}
                hint={copy.bulk.selectedRowsHint(selectedCount, formatLocale)}
              />
              <ScopeChoice
                name={`${formId}-scope`}
                checked={scope === "filtered"}
                disabled={!canUseFilteredScope}
                onSelect={() => onScopeChange("filtered")}
                title={copy.bulk.allMatchingFilters}
                hint={copy.bulk.allMatchingHint(filteredCount, formatLocale)}
              />
            </div>
          </fieldset>

          <div className="mt-6 space-y-3">
            <FieldApplyRow
              id={`${formId}-symbol`}
              label={copy.bulk.ticker}
              apply={values.applySymbol}
              onApplyChange={(applySymbol) =>
                setValues((prev) => ({ ...prev, applySymbol }))
              }
              applyLabel={copy.bulk.applyToggle}
            >
              <Input
                id={`${formId}-symbol`}
                value={values.symbol}
                onChange={(event) =>
                  setValues((prev) => ({
                    ...prev,
                    symbol: event.target.value.toUpperCase(),
                  }))
                }
                maxLength={32}
                disabled={!values.applySymbol || saving}
                placeholder={copy.bulk.tickerPlaceholder}
                className={cn(
                  LOGBOOK_FORM_INPUT_CLS,
                  "captain-touch font-mono uppercase max-md:h-11 max-md:min-h-11 max-md:text-base",
                )}
              />
            </FieldApplyRow>

            <FieldApplyRow
              id={`${formId}-name`}
              label={copy.bulk.name}
              apply={values.applyName}
              onApplyChange={(applyName) =>
                setValues((prev) => ({ ...prev, applyName }))
              }
              applyLabel={copy.bulk.applyToggle}
            >
              <Input
                id={`${formId}-name`}
                value={values.name}
                onChange={(event) =>
                  setValues((prev) => ({ ...prev, name: event.target.value }))
                }
                maxLength={bulkIdentifierNameMaxLength()}
                disabled={!values.applyName || saving}
                placeholder={copy.bulk.clearNamePlaceholder}
                className={cn(
                  LOGBOOK_FORM_INPUT_CLS,
                  "captain-touch max-md:h-11 max-md:min-h-11 max-md:text-base",
                )}
              />
            </FieldApplyRow>

            <FieldApplyRow
              id={`${formId}-exchange`}
              label={copy.bulk.exchange}
              apply={values.applyExchange}
              onApplyChange={(applyExchange) =>
                setValues((prev) => ({ ...prev, applyExchange }))
              }
              applyLabel={copy.bulk.applyToggle}
            >
              <Input
                id={`${formId}-exchange`}
                value={values.exchange}
                onChange={(event) =>
                  setValues((prev) => ({
                    ...prev,
                    exchange: event.target.value,
                  }))
                }
                maxLength={LOGBOOK_EXCHANGE_MAX_LENGTH}
                disabled={!values.applyExchange || saving}
                placeholder={copy.bulk.clearExchangePlaceholder}
                className={cn(
                  LOGBOOK_FORM_INPUT_CLS,
                  "captain-touch max-md:h-11 max-md:min-h-11 max-md:text-base",
                )}
              />
            </FieldApplyRow>

            <FieldApplyRow
              id={`${formId}-account`}
              label={copy.bulk.account}
              apply={values.applyAccount}
              onApplyChange={(applyAccount) =>
                setValues((prev) => ({ ...prev, applyAccount }))
              }
              applyLabel={copy.bulk.applyToggle}
            >
              <AccountPicker
                id={`${formId}-account`}
                hideLabel
                accounts={accounts}
                value={values.accountId}
                onChange={(accountId) =>
                  setValues((prev) => ({ ...prev, accountId }))
                }
                disabled={
                  !values.applyAccount || saving || accounts.length === 0
                }
                layout="list"
                cardTone="light"
              />
            </FieldApplyRow>
          </div>

          {built.ok ? (
            <div className="mt-5 space-y-2 rounded-xl border border-border/70 bg-card/30 px-3 py-3">
              <p className="captain-type-label text-muted-foreground">
                {copy.bulk.preview}
              </p>
              <PreviewLine
                label={copy.bulk.ticker}
                before={previewBefore.symbol}
                after={formatBulkIdentifierPreviewValue(
                  values.applySymbol ? values.symbol.toUpperCase() : "",
                )}
                active={values.applySymbol}
              />
              <PreviewLine
                label={copy.bulk.name}
                before={previewBefore.name}
                after={formatBulkIdentifierPreviewValue(values.name)}
                active={values.applyName}
              />
              <PreviewLine
                label={copy.bulk.exchange}
                before={previewBefore.exchange}
                after={formatBulkIdentifierPreviewValue(values.exchange)}
                active={values.applyExchange}
              />
              <PreviewLine
                label={copy.bulk.account}
                before={previewBefore.account}
                after={selectedAccountName}
                active={values.applyAccount}
              />
            </div>
          ) : null}

          {tickerChanges || accountChanges ? (
            <p className="captain-type-meta mt-4 leading-relaxed text-muted-foreground">
              {tickerChanges && accountChanges
                ? copy.bulk.warningTickerAndAccount
                : tickerChanges
                  ? copy.bulk.warningTicker
                  : copy.bulk.warningAccount}
            </p>
          ) : null}
        </form>

        <SheetFooter className="mt-auto gap-2 border-t border-border/30 px-6 py-4 md:px-7">
          <CaptainDecisionRow>
            <Button
              type="button"
              variant="outline"
              className={cn(
                LOGBOOK_FORM_BTN_OUTLINE,
                "captain-touch h-11 min-h-11 flex-1 sm:h-10 sm:min-h-10",
              )}
              disabled={saving}
              onClick={() => handleOpenChange(false)}
            >
              {copy.bulk.cancel}
            </Button>
            <Button
              variant="gold"
              type="submit"
              form={formId}
              className={cn(
                LOGBOOK_FORM_BTN_GOLD,
                "captain-touch h-11 min-h-11 flex-1 gap-2 sm:h-10 sm:min-h-10",
              )}
              disabled={saving || !built.ok}
            >
              {saving ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : null}
              {copy.bulk.applyTo(targetCount, formatLocale)}
            </Button>
          </CaptainDecisionRow>
        </SheetFooter>
      </SheetContent>

      <CaptainConfirmDialog
        open={largeBatchDialogOpen}
        onOpenChange={setLargeBatchDialogOpen}
        title={copy.bulk.largeBatchTitle}
        description={copy.bulk.largeBatchDescription(targetCount, formatLocale)}
        confirmLabel={copy.bulk.largeBatchConfirm(targetCount, formatLocale)}
        variant="destructive"
        loading={saving}
        onConfirm={() => void applyBulkPatch()}
      />
    </Sheet>
  );
}
