"use client";

import { SETTINGS_BILLING_PATH } from "@captain/billing-shared";
import { Check, Plus } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { CaptainDeleteButton } from "@/components/captain/captain-delete-button";
import { moneyCurrencySymbol } from "@/components/captain/money-amount-field";
import { Button, buttonVariants } from "@/components/ui/button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIsMobile } from "@/hooks/use-mobile";
import { ACCOUNTS_CREATE_HREF } from "@/lib/captain/accounts/accounts-page-shared";
import {
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";
import type {
  SavingsGoalCard,
  SavingsGoalPotOption,
} from "@/lib/captain/budget/savings-goals-shared";
import { formatMoney } from "@/lib/captain/core/formatters";
import { cn } from "@/lib/utils";

type Copy = {
  add: string;
  edit: string;
  save: string;
  cancel: string;
  delete: string;
  deleteConfirm: string;
  confirmDelete: string;
  name: string;
  namePlaceholder: string;
  amount: string;
  date: string;
  dateOptional: string;
  accounts: string;
  accountsHint: string;
  accountsRequired: string;
  noAccounts: string;
  accountsLink: string;
  doesNotMove: string;
  close: string;
  invalid: string;
  upgrade: string;
  upgradeLink: string;
  cap: string;
  saveError: string;
  deleteError: string;
};

function parseGoalAmount(raw: string): number | null {
  const value = parseBudgetMoneyInput(raw);
  if (value == null || !(value > 0)) return null;
  return Math.round(value * 100) / 100;
}

/** The box is always there, so a row reads as a choice before it is picked. */
function AccountChoice({
  name,
  balance,
  selected,
  invalid,
  onToggle,
}: {
  name: string;
  balance: string | null;
  selected: boolean;
  invalid: boolean;
  onToggle: () => void;
}) {
  return (
    <label
      data-savings-goal-account=""
      className={cn(
        "captain-touch flex min-h-12 w-full cursor-pointer items-center gap-3 rounded-[calc(var(--radius)*1.1)] border px-3 py-2 text-base transition-colors",
        "has-focus-visible:ring-2 has-focus-visible:ring-[var(--captain-gold)]/40",
        selected
          ? "border-[var(--captain-gold)]/60 bg-[color-mix(in_srgb,var(--captain-gold)_10%,transparent)]"
          : "border-border hover:border-foreground/30 hover:bg-muted/40",
        invalid && "border-destructive/60",
      )}
    >
      <input
        type="checkbox"
        className="sr-only"
        checked={selected}
        aria-invalid={invalid || undefined}
        onChange={onToggle}
      />
      <span
        aria-hidden
        className={cn(
          "flex size-5 shrink-0 items-center justify-center rounded-md border-[1.5px]",
          selected
            ? "border-[var(--captain-gold)] bg-[var(--captain-gold)] text-[var(--captain-on-gold)]"
            : "border-muted-foreground/70",
        )}
      >
        {selected ? <Check className="size-3.5" strokeWidth={3} /> : null}
      </span>
      <span className="min-w-0 flex-1 truncate font-medium">{name}</span>
      {balance ? (
        <FormattedAmount
          text={balance}
          className="shrink-0 text-sm text-muted-foreground"
        />
      ) : null}
    </label>
  );
}

function SavingsGoalSheetForm({
  goal,
  pots,
  currency,
  limitReason,
  copy,
  onOpenChange,
  onSaved,
}: {
  goal: SavingsGoalCard | null;
  pots: readonly SavingsGoalPotOption[];
  currency: string;
  limitReason: "upgrade" | "cap";
  copy: Copy;
  onOpenChange: (open: boolean) => void;
  onSaved: (kind: "save" | "delete") => void;
}) {
  const amountId = useId();
  const accountsErrorId = useId();
  const formatLocale = useFormatLocale();
  const [name, setName] = useState(goal?.name ?? "");
  const [amountText, setAmountText] = useState(
    goal ? formatBudgetMoneyInput(goal.target) : "",
  );
  const [date, setDate] = useState(goal?.targetDate ?? "");
  const [accountIds, setAccountIds] = useState<string[]>(
    // With a single account there is nothing to decide.
    goal?.accountIds ?? (pots.length === 1 && pots[0] ? [pots[0].id] : []),
  );
  const [accountsMissing, setAccountsMissing] = useState(false);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function toggleAccount(id: string) {
    setAccountsMissing(false);
    setAccountIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  }

  async function save() {
    const targetAmount = parseGoalAmount(amountText);
    const incomplete = !name.trim() || targetAmount == null;
    const noAccount = accountIds.length === 0;
    setAccountsMissing(noAccount && pots.length > 0);
    if (incomplete || noAccount) {
      setError(
        incomplete ? copy.invalid : pots.length > 0 ? null : copy.noAccounts,
      );
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(
        goal ? `/api/budget/goals/${goal.id}` : "/api/budget/goals",
        {
          method: goal ? "PATCH" : "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            name: name.trim(),
            targetAmount,
            targetDate: date || null,
            accountIds,
          }),
        },
      );
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as {
          code?: string;
        } | null;
        if (body?.code === "SAVINGS_GOAL_QUOTA") {
          setError(limitReason === "upgrade" ? copy.upgrade : copy.cap);
          return;
        }
        setError(copy.saveError);
        return;
      }
      onSaved("save");
      onOpenChange(false);
    } catch {
      setError(copy.saveError);
    } finally {
      setBusy(false);
    }
  }

  async function remove() {
    if (!goal) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/budget/goals/${goal.id}`, {
        method: "DELETE",
      });
      if (!response.ok) {
        setError(copy.deleteError);
        return;
      }
      onSaved("delete");
      onOpenChange(false);
    } catch {
      setError(copy.deleteError);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4 md:px-6 md:py-5">
        <div className="flex flex-col items-center gap-1 pt-1 pb-0.5">
          <label
            htmlFor={amountId}
            className="text-xs font-medium text-muted-foreground"
          >
            {copy.amount}
          </label>
          <div className="inline-flex cursor-text items-baseline justify-center gap-1.5 border-b border-transparent pb-0.5 transition-colors focus-within:border-[var(--captain-gold)]/55">
            <input
              id={amountId}
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-label={`${copy.amount} · ${currency}`}
              aria-invalid={
                error === copy.invalid && parseGoalAmount(amountText) == null
              }
              value={amountText}
              placeholder="0,00"
              onChange={(event) => setAmountText(event.target.value)}
              className="w-44 bg-transparent text-center font-mono text-3xl font-semibold tracking-tight text-foreground placeholder:text-placeholder outline-none sm:text-4xl"
            />
            <span
              aria-hidden
              className="font-mono text-xl font-medium text-muted-foreground/70 sm:text-2xl"
            >
              {moneyCurrencySymbol(currency)}
            </span>
          </div>
        </div>

        <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/70 bg-card/70 md:rounded-none md:border-x-0 md:border-t md:border-b-0 md:bg-transparent">
          <label className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 md:px-0">
            <span className="shrink-0 text-xs font-medium text-muted-foreground">
              {copy.name}
            </span>
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              maxLength={80}
              placeholder={copy.namePlaceholder}
              className="h-9 min-w-0 flex-1 rounded-lg border border-border/50 bg-muted/25 px-2.5 text-left text-sm font-medium text-foreground placeholder:text-placeholder transition-colors hover:border-border focus-visible:border-[var(--captain-gold)]/60 focus-visible:bg-background focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/20"
              autoComplete="off"
            />
          </label>

          <div className="px-4 py-2 md:px-0">
            <div className="flex min-h-10 items-center justify-between gap-3">
              <span className="shrink-0 text-xs font-medium text-muted-foreground">
                {copy.date}
              </span>
              <LocaleDateInput
                value={date}
                onChange={setDate}
                aria-label={copy.date}
                wrapperClassName="w-[10.5rem] shrink-0"
                className="budget-form-input budget-form-date h-9 w-full py-0 font-mono text-sm"
              />
            </div>
            <span className="captain-type-meta mt-0.5 block">
              {copy.dateOptional}
            </span>
          </div>

          <fieldset
            className="m-0 min-w-0 border-0 px-4 py-3 md:px-0"
            aria-describedby={accountsMissing ? accountsErrorId : undefined}
          >
            <legend className="float-left mb-1.5 w-full p-0 text-xs font-medium text-muted-foreground">
              {copy.accounts}
            </legend>
            {pots.length === 0 ? (
              <div className="clear-both flex flex-col gap-2">
                <p className="captain-type-meta">{copy.noAccounts}</p>
                <Link
                  href={ACCOUNTS_CREATE_HREF}
                  className={cn(
                    buttonVariants({ variant: "outline" }),
                    "captain-touch h-12 w-full gap-2 text-base",
                  )}
                >
                  <Plus className="size-4" aria-hidden />
                  {copy.accountsLink}
                </Link>
              </div>
            ) : (
              <>
                <p className="captain-type-meta clear-both mb-2">
                  {copy.accountsHint}
                </p>
                <div className="flex flex-col gap-2">
                  {pots.map((pot) => (
                    <AccountChoice
                      key={pot.id}
                      name={pot.name}
                      balance={
                        pot.balance == null
                          ? null
                          : formatMoney(
                              pot.balance,
                              currency,
                              true,
                              formatLocale,
                            )
                      }
                      selected={accountIds.includes(pot.id)}
                      invalid={accountsMissing}
                      onToggle={() => toggleAccount(pot.id)}
                    />
                  ))}
                </div>
              </>
            )}
            {accountsMissing ? (
              <p
                id={accountsErrorId}
                className="mt-2 text-sm text-destructive"
                role="alert"
              >
                {copy.accountsRequired}
              </p>
            ) : null}
          </fieldset>
        </div>
        {error === copy.upgrade ? (
          <p className="text-sm text-destructive" role="alert">
            {copy.upgrade}{" "}
            <Link href={SETTINGS_BILLING_PATH} className="underline">
              {copy.upgradeLink}
            </Link>
          </p>
        ) : error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
      </div>
      <div className="flex shrink-0 flex-col gap-2 border-t border-border/40 px-6 py-4">
        {goal ? (
          <CaptainDeleteButton
            disabled={busy}
            onClick={() => setConfirmingDelete(true)}
          >
            {copy.delete}
          </CaptainDeleteButton>
        ) : null}
        <CaptainDecisionRow>
          <Button
            type="button"
            variant="outline"
            className="h-11 captain-touch"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            {copy.cancel}
          </Button>
          <Button
            type="button"
            variant="gold"
            className="h-11 captain-touch"
            disabled={busy}
            onClick={() => void save()}
          >
            {copy.save}
          </Button>
        </CaptainDecisionRow>
      </div>
      <CaptainConfirmDialog
        open={confirmingDelete}
        onOpenChange={setConfirmingDelete}
        title={copy.deleteConfirm}
        description={goal?.name}
        confirmLabel={copy.confirmDelete}
        cancelLabel={copy.cancel}
        variant="destructive"
        loading={busy}
        onConfirm={() => remove().finally(() => setConfirmingDelete(false))}
      />
    </>
  );
}

export function SavingsGoalSheet({
  open,
  goal,
  pots,
  currency,
  limitReason,
  copy,
  onOpenChange,
  onSaved,
}: {
  open: boolean;
  goal: SavingsGoalCard | null;
  pots: readonly SavingsGoalPotOption[];
  currency: string;
  limitReason: "upgrade" | "cap";
  copy: Copy;
  onOpenChange: (open: boolean) => void;
  onSaved: (kind: "save" | "delete") => void;
}) {
  const isMobile = useIsMobile();
  const sheetSide = isMobile ? "bottom" : "right";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={sheetSide}
        dismiss={sheetSide === "bottom" ? "drag" : "overlay"}
        closeLabel={copy.close}
        data-testid="savings-goal-sheet"
        className={cn(
          "captain-sheet flex w-full flex-col overflow-hidden border-border/70 bg-card p-0",
          sheetSide === "bottom"
            ? "max-h-[95dvh] rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]"
            : "border-l sm:max-w-md",
        )}
      >
        <SheetHeader className="shrink-0 gap-1.5 border-b border-border/40 px-6 py-5 pr-14 text-left">
          <SheetTitle className="text-base font-semibold tracking-tight">
            {goal ? copy.edit : copy.add}
          </SheetTitle>
          <SheetDescription className="text-sm leading-snug text-muted-foreground">
            {copy.doesNotMove}
          </SheetDescription>
        </SheetHeader>
        {open ? (
          <SavingsGoalSheetForm
            key={goal?.id ?? "new"}
            goal={goal}
            pots={pots}
            currency={currency}
            limitReason={limitReason}
            copy={copy}
            onOpenChange={onOpenChange}
            onSaved={onSaved}
          />
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
