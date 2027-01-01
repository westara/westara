"use client";

import { useId, useState } from "react";
import { AccountFormCollapsibleSection } from "@/components/captain/accounts/account-form-collapsible-section";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import {
  MoneyAmountField,
  moneyCurrencySymbol,
} from "@/components/captain/money-amount-field";
import { Button } from "@/components/ui/button";
import { LocaleDateInput } from "@/components/ui/german-date-input";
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
import { useIsMobile } from "@/hooks/use-mobile";
import { useReceivablesCopy } from "@/hooks/use-receivables-copy";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import {
  FIAT_ACCOUNT_CURRENCIES,
  isFiatAccountCurrency,
} from "@/lib/captain/accounts/account-currency-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { isoDateToday } from "@/lib/captain/core/date-picker-calendar-shared";
import { parseGermanMoneyInput } from "@/lib/captain/core/number-input-shared";
import {
  parseReceivableAmount,
  parseReceivableRate,
  receivablePayoutLocked,
} from "@/lib/captain/receivables/receivable-form-shared";
import type { ReceivablePlanKind } from "@/lib/captain/receivables/receivable-types-shared";
import {
  LOGBOOK_FORM_BTN_GOLD,
  LOGBOOK_FORM_BTN_OUTLINE,
  LOGBOOK_FORM_INPUT_CLS,
  LOGBOOK_FORM_SELECT_CLS,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { captainToast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type ReceivableFormSheetProps = {
  open: boolean;
  mode: "create" | "edit";
  row: AccountSettingsRow | null;
  baseCurrency: string;
  borrowerChips: readonly string[];
  /** Existing Inhaber names, so the loan joins that Konten group. */
  ownerChips?: readonly string[];
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
};

function defaultCurrency(baseCurrency: string): string {
  return isFiatAccountCurrency(baseCurrency) ? baseCurrency : "EUR";
}

const FIELD = "space-y-2";
const FIELD_HINT = "captain-type-meta leading-snug text-muted-foreground";
const FORM_CONTROL = `${LOGBOOK_FORM_INPUT_CLS} captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10`;
const FORM_SELECT = `${LOGBOOK_FORM_SELECT_CLS} captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10`;
const CHIP =
  "captain-touch captain-focus-ring inline-flex h-11 min-h-11 items-center rounded-md border border-border/60 px-3 text-sm text-foreground sm:h-10 sm:min-h-10";

export function ReceivableFormSheet({
  open,
  mode,
  row,
  baseCurrency,
  borrowerChips,
  ownerChips = [],
  onOpenChange,
  onSaved,
}: ReceivableFormSheetProps) {
  const copy = useReceivablesCopy();
  const isMobile = useIsMobile();
  const sheetSide = isMobile ? "bottom" : "right";
  const formId = useId();
  const morePanelId = `${formId}-more`;
  const { toastCaptainError } = useCaptainErrorToast();
  const view = row?.receivable ?? null;
  const locked =
    mode === "edit" && view != null && receivablePayoutLocked(view.events);
  const [label, setLabel] = useState(row?.name ?? "");
  const [owner, setOwner] = useState(
    row?.ownerLabel?.trim() ||
      (mode === "create" && ownerChips.length === 1
        ? (ownerChips[0] ?? "")
        : ""),
  );
  const [amount, setAmount] = useState(
    view && view.paidOut > 0 ? String(view.paidOut) : "",
  );
  const [date, setDate] = useState(
    view?.events.find((event) => event.kind === "payout")?.date ??
      row?.purchaseDate ??
      isoDateToday(),
  );
  const [currency, setCurrency] = useState(
    row?.nativeCurrency ?? defaultCurrency(baseCurrency),
  );
  const [planKind, setPlanKind] = useState<ReceivablePlanKind>(
    view?.planKind ?? "open",
  );
  const [instalment, setInstalment] = useState(
    view?.instalment != null ? String(view.instalment) : "",
  );
  const [firstDue, setFirstDue] = useState(view?.firstDue ?? "");
  const [dueDate, setDueDate] = useState(view?.dueDate ?? "");
  const [interestOn, setInterestOn] = useState(view?.interestRatePa != null);
  const [rate, setRate] = useState(
    view?.interestRatePa != null ? String(view.interestRatePa) : "",
  );
  const [notes, setNotes] = useState(row?.notes ?? "");
  const [includeInTotal, setIncludeInTotal] = useState(
    row?.includeInTotal !== false,
  );
  const [more, setMore] = useState(
    mode === "edit" &&
      (view?.planKind !== "open" ||
        view?.interestRatePa != null ||
        Boolean(row?.notes)),
  );
  const [saving, setSaving] = useState(false);
  const [labelError, setLabelError] = useState(false);
  const [amountError, setAmountError] = useState(false);

  async function save() {
    const nextLabel = label.trim();
    const parsed = parseReceivableAmount(amount);
    if (!nextLabel || nextLabel.length > 32) {
      setLabelError(true);
      return;
    }
    if (!locked && parsed == null) {
      setAmountError(true);
      return;
    }
    setLabelError(false);
    setAmountError(false);
    const parsedRate = interestOn ? parseReceivableRate(rate) : null;
    const parsedInstalment =
      planKind === "monthly" ? parseReceivableAmount(instalment) : null;
    const body = {
      label: nextLabel,
      notes: notes.trim() || null,
      includeInTotal,
      ownerLabel: owner.trim() || null,
      planKind,
      instalment: parsedInstalment,
      firstDue: planKind === "monthly" && firstDue ? firstDue : null,
      dueDate: planKind === "one_off" && dueDate ? dueDate : null,
      interestRatePa: interestOn ? parsedRate : null,
      ...(locked
        ? {}
        : {
            amount: parsed,
            date,
            currency,
          }),
    };
    setSaving(true);
    try {
      if (mode === "create") {
        await captainFetchJson("/api/receivables", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ ...body, amount: parsed, date, currency }),
        });
      } else if (row) {
        await captainFetchJson(`/api/receivables/${row.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(body),
        });
      }
      onSaved();
      onOpenChange(false);
    } catch (error) {
      if (
        error instanceof CaptainFetchError &&
        error.code === "QUOTA_EXCEEDED"
      ) {
        captainToast.error(copy.cap);
      } else {
        toastCaptainError(copy.couldNotSave, error);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={sheetSide}
        dismiss="drag"
        className={cn(
          "accounts-hub-sheet captain-sheet flex w-full flex-col overflow-hidden border-[var(--captain-gold)]/15 bg-card p-0",
          sheetSide === "bottom"
            ? "max-h-[95dvh] rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]"
            : "border-l sm:max-w-md",
        )}
      >
        <SheetHeader className="shrink-0 space-y-1 border-b border-border/30 px-6 py-5 pr-12 text-left md:px-7">
          <p className="captain-type-label text-[var(--captain-gold-dim)]">
            {mode === "create" ? copy.eyebrowNew : copy.eyebrowEdit}
          </p>
          <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
            {mode === "create" ? copy.addTitle : copy.editTitle}
          </SheetTitle>
          {mode === "create" ? (
            <SheetDescription className="text-[0.9375rem] leading-snug text-muted-foreground sm:text-sm">
              {copy.legal}
            </SheetDescription>
          ) : (
            <SheetDescription className="sr-only">
              {copy.editTitle}
            </SheetDescription>
          )}
        </SheetHeader>
        <form
          id={formId}
          className="min-h-0 flex-1 space-y-4 overflow-y-auto px-4 py-4 md:px-6 md:py-5"
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          {/* North Star: Hero Amount at top + Grouped Card (Phone) / Hairline Rows (Desktop). */}
          <div className="flex flex-col items-center gap-1 pt-1 pb-0.5">
            <label
              htmlFor="receivable-amount"
              className="text-xs font-medium text-muted-foreground"
            >
              {copy.amount}
            </label>
            <div className="inline-flex cursor-text items-baseline justify-center gap-1.5 border-b border-transparent pb-0.5 transition-colors focus-within:border-[var(--captain-gold)]/55">
              <input
                id="receivable-amount"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                aria-label={`${copy.amount} · ${currency}`}
                aria-invalid={amountError}
                disabled={locked || saving}
                value={amount}
                placeholder="0,00"
                onChange={(event) => setAmount(event.target.value)}
                className="w-44 bg-transparent text-center font-mono text-3xl font-semibold tracking-tight text-foreground placeholder:text-placeholder outline-none disabled:opacity-50 sm:text-4xl"
              />
              <span
                aria-hidden
                className="font-mono text-xl font-medium text-muted-foreground/70 sm:text-2xl"
              >
                {moneyCurrencySymbol(currency)}
              </span>
            </div>
            {locked ? (
              <p className={cn(FIELD_HINT, "text-center")}>
                {copy.payoutLocked}
              </p>
            ) : null}
          </div>

          <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/70 bg-card/70 md:rounded-none md:border-x-0 md:border-t md:border-b-0 md:bg-transparent">
            <div className="space-y-1.5 px-4 py-2.5 md:px-0 md:py-3">
              <div className="flex min-h-10 items-center justify-between gap-3">
                <Label
                  htmlFor="receivable-who"
                  className="shrink-0 text-xs font-medium text-muted-foreground"
                >
                  {copy.who}
                </Label>
                <input
                  id="receivable-who"
                  maxLength={32}
                  value={label}
                  placeholder={copy.whoPlaceholder}
                  aria-invalid={labelError}
                  aria-describedby="receivable-who-hint"
                  disabled={saving}
                  onChange={(event) => setLabel(event.target.value)}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-border/50 bg-muted/25 px-2.5 text-left text-sm font-medium text-foreground placeholder:text-placeholder transition-colors hover:border-border focus-visible:border-[var(--captain-gold)]/60 focus-visible:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/20"
                />
              </div>
              <p id="receivable-who-hint" className={FIELD_HINT}>
                {copy.whoHint}
              </p>
              {borrowerChips.length > 0 ? (
                <div className="flex flex-wrap gap-2">
                  {borrowerChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      aria-pressed={label === chip}
                      className={cn(CHIP, label === chip && "bg-muted")}
                      onClick={() => setLabel(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="space-y-1.5 px-4 py-2.5 md:px-0 md:py-3">
              <div className="flex min-h-10 items-center justify-between gap-3">
                <Label
                  htmlFor="receivable-owner"
                  className="shrink-0 text-xs font-medium text-muted-foreground"
                >
                  {copy.owner}
                </Label>
                <input
                  id="receivable-owner"
                  maxLength={64}
                  value={owner}
                  placeholder={copy.ownerPlaceholder}
                  disabled={saving}
                  onChange={(event) => setOwner(event.target.value)}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-border/50 bg-muted/25 px-2.5 text-left text-sm text-foreground placeholder:text-placeholder transition-colors hover:border-border focus-visible:border-[var(--captain-gold)]/60 focus-visible:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/20"
                />
              </div>
              {ownerChips.length > 1 ? (
                <div className="flex flex-wrap gap-2">
                  {ownerChips.map((chip) => (
                    <button
                      key={chip}
                      type="button"
                      aria-pressed={owner === chip}
                      className={cn(CHIP, owner === chip && "bg-muted")}
                      onClick={() => setOwner(chip)}
                    >
                      {chip}
                    </button>
                  ))}
                </div>
              ) : null}
            </div>

            <div className="flex min-h-11 items-center justify-between gap-3 px-4 py-2 md:px-0">
              <Label
                htmlFor="receivable-date"
                className="shrink-0 text-xs font-medium text-muted-foreground"
              >
                {copy.date}
              </Label>
              <LocaleDateInput
                id="receivable-date"
                value={date}
                disabled={locked || saving}
                onChange={setDate}
                wrapperClassName="w-[10.5rem] shrink-0"
                className="budget-form-input budget-form-date h-9 w-full py-0 font-mono text-sm"
              />
            </div>
          </div>

          <AccountFormCollapsibleSection
            title={copy.more}
            open={more}
            onToggle={() => setMore((open) => !open)}
            panelId={morePanelId}
            toggleShow={copy.detailsShow}
            toggleHide={copy.detailsHide}
            summary={null}
          >
            <fieldset className="space-y-2">
              <legend className="text-xs font-medium text-muted-foreground">
                {copy.plan}
              </legend>
              <div className="grid grid-cols-3 gap-1 rounded-xl bg-muted/50 p-1">
                {(
                  [
                    ["open", copy.planOpen],
                    ["one_off", copy.planOneOff],
                    ["monthly", copy.planMonthly],
                  ] as const
                ).map(([kind, text]) => (
                  <label
                    key={kind}
                    className={cn(
                      "flex min-h-9 cursor-pointer items-center justify-center rounded-lg px-2 text-center text-xs font-medium transition-colors",
                      planKind === kind
                        ? "bg-card text-foreground shadow-2xs"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <input
                      type="radio"
                      name="receivable-plan"
                      className="sr-only"
                      checked={planKind === kind}
                      onChange={() => setPlanKind(kind)}
                    />
                    {text}
                  </label>
                ))}
              </div>
            </fieldset>
            {planKind === "monthly" ? (
              <div className="grid gap-5 sm:grid-cols-2">
                <MoneyAmountField
                  id="receivable-instalment"
                  label={copy.instalment}
                  currencyCode={currency}
                  currencySymbol={moneyCurrencySymbol(currency)}
                  labelClassName="captain-field-label"
                  value={instalment}
                  onChange={setInstalment}
                  disabled={saving}
                  parseValue={parseGermanMoneyInput}
                />
                <div className={FIELD}>
                  <Label htmlFor="receivable-from">{copy.from}</Label>
                  <LocaleDateInput
                    id="receivable-from"
                    value={firstDue}
                    disabled={saving}
                    onChange={setFirstDue}
                    className={FORM_CONTROL}
                  />
                </div>
              </div>
            ) : null}
            {planKind === "one_off" ? (
              <div className={FIELD}>
                <Label htmlFor="receivable-due">{copy.dueOn}</Label>
                <LocaleDateInput
                  id="receivable-due"
                  value={dueDate}
                  disabled={saving}
                  onChange={setDueDate}
                  className={FORM_CONTROL}
                />
              </div>
            ) : null}
            <button
              type="button"
              role="switch"
              aria-checked={interestOn}
              disabled={saving}
              onClick={() => setInterestOn((prev) => !prev)}
              className="captain-touch captain-focus-ring flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/60 px-3.5 py-2 text-left transition-colors hover:bg-muted/30 disabled:opacity-50"
            >
              <span className="text-sm font-medium leading-snug text-foreground">
                {copy.interest}
              </span>
              <span
                aria-hidden
                className={cn(
                  "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
                  interestOn ? "bg-[var(--captain-gold)]" : "bg-muted",
                )}
              >
                <span
                  className={cn(
                    "inline-block size-4.5 rounded-full bg-white shadow-xs transition-transform",
                    interestOn ? "translate-x-5.5" : "translate-x-1",
                  )}
                />
              </span>
            </button>
            {interestOn ? (
              <div className={FIELD}>
                <Label htmlFor="receivable-rate">{copy.interestRate}</Label>
                <Input
                  id="receivable-rate"
                  inputMode="decimal"
                  value={rate}
                  disabled={saving}
                  className={cn(FORM_CONTROL, "font-mono tabular-nums")}
                  onChange={(event) => setRate(event.target.value)}
                />
              </div>
            ) : null}
            <div className={FIELD}>
              <Label htmlFor="receivable-currency">{copy.currency}</Label>
              <select
                id="receivable-currency"
                className={FORM_SELECT}
                value={currency}
                disabled={locked || saving}
                onChange={(event) => setCurrency(event.target.value)}
              >
                {FIAT_ACCOUNT_CURRENCIES.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
            </div>
            <div className={FIELD}>
              <Label htmlFor="receivable-note">{copy.note}</Label>
              <textarea
                id="receivable-note"
                value={notes}
                maxLength={2000}
                rows={2}
                disabled={saving}
                className="captain-input min-h-20 px-4 py-2"
                onChange={(event) => setNotes(event.target.value)}
              />
            </div>
            <button
              type="button"
              role="switch"
              aria-checked={includeInTotal}
              disabled={saving}
              onClick={() => setIncludeInTotal((prev) => !prev)}
              className="captain-touch captain-focus-ring flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border border-border/60 bg-card/60 px-3.5 py-2 text-left transition-colors hover:bg-muted/30 disabled:opacity-50"
            >
              <span className="text-sm font-medium leading-snug text-foreground">
                {copy.include}
              </span>
              <span
                aria-hidden
                className={cn(
                  "relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors",
                  includeInTotal ? "bg-[var(--captain-gold)]" : "bg-muted",
                )}
              >
                <span
                  className={cn(
                    "inline-block size-4.5 rounded-full bg-white shadow-xs transition-transform",
                    includeInTotal ? "translate-x-5.5" : "translate-x-1",
                  )}
                />
              </span>
            </button>
          </AccountFormCollapsibleSection>
        </form>
        <SheetFooter className="accounts-hub-footer shrink-0 gap-3 border-t border-border/30 px-6 py-4 md:px-7 sm:flex-col sm:items-stretch">
          <CaptainDecisionRow>
            <Button
              type="button"
              variant="outline"
              className={cn(
                LOGBOOK_FORM_BTN_OUTLINE,
                "captain-touch h-11 min-h-11 w-full sm:h-10 sm:min-h-10",
              )}
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              {copy.cancel}
            </Button>
            <Button
              type="submit"
              form={formId}
              variant="gold"
              className={cn(
                LOGBOOK_FORM_BTN_GOLD,
                "captain-touch h-11 min-h-11 w-full sm:h-10 sm:min-h-10",
              )}
              disabled={saving}
            >
              {copy.save}
            </Button>
          </CaptainDecisionRow>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
