"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import {
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { CashFormSheet } from "@/components/captain/cash/cash-form-sheet";
import { Button } from "@/components/ui/button";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { formatCashCardFullDate } from "@/lib/captain/bridge/bridge-cash-card-state-shared";
import {
  type CashDepositItem,
  cashDepositOverspend,
} from "@/lib/captain/budget/budget-cash-deposit-shared";
import { bookCashDepositClient } from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type Wallet = { id: string; name: string; balance: number };

const WALLET_ROW_CLASS =
  "cash-deposit-wallet flex min-h-11 items-center gap-3 border-b border-border py-2 text-left last:border-b-0";

function DepositWalletRow({
  row,
  choose,
  selected,
  balance,
  onSelect,
}: {
  row: Wallet;
  choose: boolean;
  selected: boolean;
  balance: string;
  onSelect: () => void;
}) {
  const name = (
    <span className="min-w-0 flex-1 text-base font-medium sm:text-sm">
      {row.name}
    </span>
  );
  const stand = (
    <span className="shrink-0 text-base sm:text-sm">
      <FormattedNumericText text={balance} />
    </span>
  );
  if (!choose) {
    return (
      <div className={WALLET_ROW_CLASS}>
        {name}
        {stand}
      </div>
    );
  }
  return (
    <label className={cn(WALLET_ROW_CLASS, "cursor-pointer")}>
      <input
        type="radio"
        name="cash-deposit-wallet"
        value={row.id}
        checked={selected}
        onChange={onSelect}
      />
      {name}
      {stand}
    </label>
  );
}

/**
 * An open Giro deposit. One wallet is shown as a fact. Several are a
 * hairline radio list. A shortfall keeps Book off — the tin cannot go below 0.
 */
export function CashDepositSheet({
  open,
  onOpenChange,
  deposit,
  wallets,
  onSaved,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  deposit: CashDepositItem;
  wallets: readonly Wallet[];
  onSaved: () => Promise<void> | void;
}) {
  const t = useTranslations("cash");
  const { money, formatLocale } = useFormatBaseMoney();
  const [walletId, setWalletId] = useState(
    wallets.length === 1 ? (wallets[0]?.id ?? "") : "",
  );
  const [saving, setSaving] = useState(false);
  const wallet = wallets.find((row) => row.id === walletId);
  const overspend = wallet
    ? cashDepositOverspend(wallet.balance, deposit.amount)
    : null;

  const book = async () => {
    if (!wallet || saving) return;
    setSaving(true);
    try {
      const { balance } = await bookCashDepositClient({
        budgetTransactionId: deposit.budgetTransactionId,
        walletAccountId: wallet.id,
      });
      toast.success(t("deposit.bookedToast", { amount: money(balance) }));
      await onSaved();
      onOpenChange(false);
    } catch {
      toast.error(t("errors.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const after =
    wallet == null
      ? null
      : Math.round((wallet.balance - Math.abs(deposit.amount)) * 100) / 100;
  const choose = wallets.length > 1;

  return (
    <CashFormSheet
      open={open}
      onOpenChange={onOpenChange}
      aria-label={t("deposit.title")}
      closeLabel={t("aria.closeSheet")}
      data-cash-deposit-sheet
    >
      <BudgetSheetHeader
        title={t("deposit.title")}
        subtitle={
          <FormattedNumericText
            text={t("deposit.subtitle", {
              date: formatCashCardFullDate(deposit.date, formatLocale),
              amount: money(deposit.amount),
            })}
          />
        }
      />
      <BudgetSheetBody className="gap-4">
        <p className="captain-type-meta text-muted-foreground">
          {t("deposit.helper")}
        </p>
        <fieldset className="cash-deposit-wallets min-w-0">
          <legend className="mb-1 text-base font-medium sm:text-sm">
            {choose ? t("deposit.pickWallet") : t("walletLabel")}
          </legend>
          <div className="flex flex-col">
            {wallets.map((row) => (
              <DepositWalletRow
                key={row.id}
                row={row}
                choose={choose}
                selected={walletId === row.id}
                balance={money(row.balance)}
                onSelect={() => setWalletId(row.id)}
              />
            ))}
          </div>
        </fieldset>
      </BudgetSheetBody>
      <BudgetSheetFooter className="gap-3">
        {overspend != null ? (
          <p className="text-sm text-[var(--captain-crimson)]" role="alert">
            <FormattedNumericText
              text={t("deposit.overspend", { amount: money(overspend) })}
            />
          </p>
        ) : after != null ? (
          <p className="text-base font-semibold sm:text-sm">
            <FormattedNumericText
              text={t("deposit.after", { amount: money(after) })}
            />
          </p>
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
          <Button
            type="button"
            variant="gold"
            className="captain-touch min-h-11"
            disabled={!wallet || saving || overspend != null}
            onClick={() => void book()}
            data-cash-deposit-book
          >
            {t("deposit.book")}
          </Button>
        </CaptainDecisionRow>
      </BudgetSheetFooter>
    </CashFormSheet>
  );
}
