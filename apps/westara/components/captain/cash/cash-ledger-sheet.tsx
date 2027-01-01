"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";

import { BudgetMoneyAmountField } from "@/components/captain/budget/budget-money-amount-field";
import {
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { CaptainDeleteButton } from "@/components/captain/captain-delete-button";
import { CashFormSheet } from "@/components/captain/cash/cash-form-sheet";
import { formatCashSigned } from "@/components/captain/cash/cash-wallet-face";
import { moneyCurrencySymbol } from "@/components/captain/money-amount-field";
import { Button } from "@/components/ui/button";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Label } from "@/components/ui/label";
import { useBaseCurrency } from "@/hooks/use-base-currency";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useIsMobile } from "@/hooks/use-mobile";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import {
  cashLedgerAmountAllowed,
  cashOpeningDefaultDate,
  cashStandAfterEdit,
} from "@/lib/captain/budget/budget-cash-ledger-shared";
import type {
  CashArrivalEntry,
  CashLedgerEdit,
} from "@/lib/captain/budget/budget-cash-tape-shared";
import {
  addCashOpeningClient,
  deleteCashLedgerEntryClient,
  updateCashLedgerEntryClient,
} from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import { berlinCashToday } from "@/lib/captain/budget/budget-cash-wallet-shared";
import {
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

const FIELD_LABEL_CLASS =
  "budget-form-label text-xs font-medium tracking-normal normal-case";

/** The Portemonnaie holds euros, whatever the portfolio currency is. */
const WALLET_CURRENCY = "EUR";

export type CashLedgerSheetMode =
  | { kind: "add" }
  | { kind: "edit"; entry: CashArrivalEntry; edit: CashLedgerEdit };

type CashLedgerSheetProps = {
  mode: CashLedgerSheetMode;
  walletAccountId: string;
  /** Day of the oldest entry. A new opening goes before it. */
  firstEntry?: string | null;
  person: string | null;
  /** Euros in the tin now. Shown as the balance after an amount change. */
  stand: number;
  onOpenChange: (open: boolean) => void;
  onSaved: () => Promise<void> | void;
};

/** Opening balance, or a movement typed by hand: amount and day. */
export function CashLedgerSheet({
  mode,
  walletAccountId,
  firstEntry,
  person,
  stand,
  onOpenChange,
  onSaved,
}: CashLedgerSheetProps) {
  const t = useTranslations("cash");
  const isMobile = useIsMobile();
  const uid = useId();
  const queryClient = useQueryClient();
  const { money } = useFormatBaseMoney();
  const { toastCaptainError } = useCaptainErrorToast();
  const [today] = useState(() => berlinCashToday());
  const entry = mode.kind === "edit" ? mode.entry : null;
  const kind = mode.kind === "edit" ? mode.edit.kind : "opening";
  // From a file, or its withdrawal is gone: nothing to edit.
  const removeOnly = kind === "remove";
  const [raw, setRaw] = useState(() =>
    mode.kind === "edit" && mode.edit.amount >= 0
      ? formatBudgetMoneyInput(mode.edit.amount)
      : "",
  );
  const [date, setDate] = useState(
    () => entry?.date.slice(0, 10) ?? cashOpeningDefaultDate(today, firstEntry),
  );
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const amount = parseBudgetMoneyInput(raw);
  const inFuture = date > today;
  const canSave =
    !saving &&
    date !== "" &&
    !inFuture &&
    amount != null &&
    cashLedgerAmountAllowed(kind, amount);
  const title = t(ledgerTitleKey(mode));

  const finish = async (message: string) => {
    toast.success(message);
    onOpenChange(false);
    invalidateCaptainBarStats(queryClient);
    await onSaved();
  };

  const save = () => {
    if (!canSave || amount == null) return;
    void withBusy(setSaving, async () => {
      try {
        if (entry) {
          await updateCashLedgerEntryClient(
            { entryId: entry.id, amount, date },
            person,
          );
        } else {
          await addCashOpeningClient({ walletAccountId, amount, date }, person);
        }
      } catch (err) {
        toastCaptainError(t("toast.error"), err);
        return;
      }
      await finish(t("toast.saved"));
    });
  };

  const remove = () =>
    withBusy(setSaving, async () => {
      if (!entry) return;
      try {
        await deleteCashLedgerEntryClient(entry.id, person);
      } catch (err) {
        toastCaptainError(t("toast.error"), err);
        return;
      }
      await finish(t("opening.deleted"));
    });

  return (
    <CashFormSheet
      open
      onOpenChange={onOpenChange}
      aria-label={title}
      closeLabel={t("aria.closeSheet")}
      data-cash-ledger-sheet
    >
      <BudgetSheetHeader title={title} />
      <BudgetSheetBody>
        {entry && removeOnly ? (
          <p className="text-2xl font-semibold tabular-nums">
            {formatCashSigned(entry.signed, money)}
          </p>
        ) : null}
        <div className="budget-form-stack" hidden={removeOnly}>
          <BudgetMoneyAmountField
            id={`${uid}-amount`}
            label={t("sheet.amountLabel")}
            currencyCode={WALLET_CURRENCY}
            currencySymbol={moneyCurrencySymbol(WALLET_CURRENCY)}
            value={raw}
            onChange={setRaw}
            format="money"
            autoFocus={!isMobile}
            className="min-w-0"
          />
          <LedgerDateField
            uid={uid}
            value={date}
            onChange={setDate}
            inFuture={inFuture}
            isOpening={kind === "opening"}
          />
        </div>
      </BudgetSheetBody>
      <BudgetSheetFooter className="gap-3">
        {removeOnly ? null : (
          <StandAfter
            after={cashStandAfterEdit({ stand, entry, amount, date })}
          />
        )}
        {entry && kind !== "opening" ? (
          <CaptainDeleteButton
            onClick={() => setConfirmDelete(true)}
            disabled={saving}
          >
            {t("page.delete")}
          </CaptainDeleteButton>
        ) : null}
        <CaptainDecisionRow>
          <Button
            type="button"
            variant="outline"
            className="captain-touch min-h-11"
            onClick={() => onOpenChange(false)}
          >
            {t("actions.cancel")}
          </Button>
          {removeOnly ? null : (
            <Button
              type="button"
              variant="gold"
              className="captain-touch min-h-11"
              onClick={save}
              disabled={!canSave}
            >
              {t("actions.save")}
            </Button>
          )}
        </CaptainDecisionRow>
      </BudgetSheetFooter>
      <CaptainConfirmDialog
        open={confirmDelete}
        onOpenChange={setConfirmDelete}
        title={t("page.deleteConfirm")}
        description={entry ? formatCashSigned(entry.signed, money) : null}
        confirmLabel={t("page.delete")}
        cancelLabel={t("actions.cancel")}
        variant="destructive"
        loading={saving}
        onConfirm={() => remove().finally(() => setConfirmDelete(false))}
      />
    </CashFormSheet>
  );
}

function ledgerTitleKey(mode: CashLedgerSheetMode) {
  if (mode.kind === "add") return "opening.add";
  if (mode.edit.kind === "opening") return "history.opening";
  return mode.entry.origin === "out" ? "history.left" : "history.arrived";
}

function LedgerDateField({
  uid,
  value,
  onChange,
  inFuture,
  isOpening,
}: {
  uid: string;
  value: string;
  onChange: (value: string) => void;
  inFuture: boolean;
  isOpening: boolean;
}) {
  const t = useTranslations("cash");
  const hintId = `${uid}-hint`;
  return (
    <div className="budget-form-field min-w-0">
      <Label htmlFor={`${uid}-date`} className={FIELD_LABEL_CLASS}>
        {t("page.date")}
      </Label>
      <LocaleDateInput
        id={`${uid}-date`}
        value={value}
        onChange={onChange}
        className="budget-form-input h-11"
        aria-invalid={inFuture || undefined}
        aria-describedby={isOpening || inFuture ? hintId : undefined}
      />
      {inFuture ? (
        <p
          id={hintId}
          role="alert"
          className="text-sm text-[var(--captain-crimson)]"
        >
          {t("opening.future")}
        </p>
      ) : isOpening ? (
        <p
          id={hintId}
          className="captain-type-meta text-pretty text-muted-foreground"
        >
          {t("opening.hint")}
        </p>
      ) : null}
    </div>
  );
}

/** The balance after this change. Only where the app shows euros. */
function StandAfter({ after }: { after: number | null }) {
  const t = useTranslations("cash");
  const { money } = useFormatBaseMoney();
  const baseCurrency = useBaseCurrency();
  if (after == null || baseCurrency !== WALLET_CURRENCY) return null;
  return (
    <p
      className="text-base font-semibold sm:text-sm"
      aria-live="polite"
      data-cash-stand-after
    >
      <FormattedNumericText
        text={t("opening.standAfter", {
          amount: formatCashSigned(after, money),
        })}
        zero="figure"
      />
    </p>
  );
}
