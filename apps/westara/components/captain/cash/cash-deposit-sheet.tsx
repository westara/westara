"use client";

import { Check } from "lucide-react";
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
  "cash-deposit-wallet flex min-h-12 items-center gap-3 px-4 py-2.5 text-left transition-colors md:px-1";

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
    <span className="shrink-0 font-mono text-base sm:text-sm">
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
    <label
      className={cn(
        WALLET_ROW_CLASS,
        "cursor-pointer",
        selected ? "bg-[var(--captain-gold)]/8" : "hover:bg-muted/30",
      )}
    >
      <input
        type="radio"
        name="cash-deposit-wallet"
        value={row.id}
        checked={selected}
        onChange={onSelect}
        className="sr-only"
      />
      <span
        aria-hidden
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors",
          selected
            ? "border-[var(--captain-gold)] bg-[var(--captain-gold)] text-[#1c1813]"
            : "border-border/80 bg-transparent",
        )}
      >
        {selected ? <Check className="size-3 stroke-[2.75]" /> : null}
      </span>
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
        subtitle={formatCashCardFullDate(deposit.date, formatLocale)}
      />
      <BudgetSheetBody className="gap-4 px-4 py-4 md:px-6 md:py-5">
        <div className="flex flex-col items-center gap-2 pt-1 pb-2">
          <p className="border-b border-border/70 px-2 pb-1 font-mono text-3xl font-semibold tracking-tight text-foreground sm:text-4xl">
            <FormattedNumericText text={money(deposit.amount)} />
          </p>
          <p className="max-w-xs text-center captain-type-meta text-pretty text-muted-foreground">
            {t("deposit.helper")}
          </p>
        </div>

        <fieldset className="cash-deposit-wallets min-w-0">
          <legend className="mb-2 px-1 text-xs font-medium text-muted-foreground md:px-0">
            {choose ? t("deposit.pickWallet") : t("walletLabel")}
          </legend>
          <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/70 bg-card/70 md:rounded-none md:border-x-0 md:border-t md:border-b-0 md:bg-transparent">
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

        {overspend != null ? (
          <p
            className="rounded-xl bg-[var(--captain-crimson)]/10 px-3.5 py-2.5 text-sm font-medium text-[var(--captain-crimson)]"
            role="alert"
          >
            <FormattedNumericText
              text={t("deposit.overspend", { amount: money(overspend) })}
            />
          </p>
        ) : after != null ? (
          <p className="rounded-xl bg-emerald-500/10 px-3.5 py-2.5 text-sm font-medium text-emerald-700 dark:text-emerald-300">
            <FormattedNumericText
              text={t("deposit.after", { amount: money(after) })}
            />
          </p>
        ) : null}
      </BudgetSheetBody>
      <BudgetSheetFooter>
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
