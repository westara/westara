"use client";

import { SETTINGS_BILLING_PATH } from "@captain/billing-shared";
import { Check, Trash2 } from "lucide-react";
import Link from "next/link";
import { useId, useState } from "react";
import { BudgetMoneyAmountField } from "@/components/captain/budget/budget-money-amount-field";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { moneyCurrencySymbol } from "@/components/captain/money-amount-field";
import { Button } from "@/components/ui/button";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  formatBudgetMoneyInput,
  parseBudgetMoneyInput,
} from "@/lib/captain/budget/budget-money-input-shared";
import type {
  SavingsGoalCard,
  SavingsGoalPotOption,
} from "@/lib/captain/budget/savings-goals-shared";
import { LOGBOOK_FORM_BTN_DESTRUCTIVE } from "@/lib/captain/reports/logbook-form-ui-shared";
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
  const [name, setName] = useState(goal?.name ?? "");
  const [amountText, setAmountText] = useState(
    goal ? formatBudgetMoneyInput(goal.target) : "",
  );
  const [date, setDate] = useState(goal?.targetDate ?? "");
  const [accountIds, setAccountIds] = useState<string[]>(
    goal?.accountIds ?? [],
  );
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function toggleAccount(id: string) {
    setAccountIds((current) =>
      current.includes(id)
        ? current.filter((item) => item !== id)
        : [...current, id],
    );
  }

  async function save() {
    const targetAmount = parseGoalAmount(amountText);
    if (!name.trim() || targetAmount == null || accountIds.length === 0) {
      setError(copy.invalid);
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
      <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
        <label className="flex flex-col gap-1.5">
          <span className="captain-type-label">{copy.name}</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            placeholder={copy.namePlaceholder}
            className="captain-input captain-focus-ring h-11 w-full rounded-[calc(var(--radius)*1.1)]"
            autoComplete="off"
          />
        </label>
        <div className="flex flex-col gap-1.5">
          <label htmlFor={amountId} className="captain-type-label">
            {copy.amount}
          </label>
          <BudgetMoneyAmountField
            id={amountId}
            hideLabel
            label={copy.amount}
            currencyCode={currency}
            currencySymbol={moneyCurrencySymbol(currency)}
            value={amountText}
            onChange={setAmountText}
            format="money"
            aria-invalid={
              error === copy.invalid && parseGoalAmount(amountText) == null
            }
          />
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="captain-type-label">{copy.date}</span>
          <LocaleDateInput
            value={date}
            onChange={setDate}
            aria-label={copy.date}
            className="captain-input captain-focus-ring h-11 w-full rounded-[calc(var(--radius)*1.1)]"
          />
          <span className="captain-type-meta">{copy.dateOptional}</span>
        </div>
        <fieldset className="m-0 min-w-0 border-0 p-0">
          <legend className="captain-type-label float-left mb-1.5 w-full p-0">
            {copy.accounts}
          </legend>
          <p className="captain-type-meta mb-2">{copy.accountsHint}</p>
          {pots.length === 0 ? (
            <p className="captain-type-meta">
              {copy.noAccounts}{" "}
              <Link href="/accounts" className="text-foreground underline">
                {copy.accountsLink}
              </Link>
            </p>
          ) : (
            <div className="flex flex-col gap-2">
              {pots.map((pot) => {
                const selected = accountIds.includes(pot.id);
                return (
                  <button
                    key={pot.id}
                    type="button"
                    data-savings-goal-account=""
                    aria-pressed={selected}
                    onClick={() => toggleAccount(pot.id)}
                    className={cn(
                      "captain-input captain-focus-ring flex h-11 w-full items-center gap-3 rounded-[calc(var(--radius)*1.1)] px-3 text-left text-base font-medium",
                      selected &&
                        "border-[var(--captain-gold)]/50 bg-[color-mix(in_srgb,var(--captain-gold)_8%,transparent)]",
                    )}
                  >
                    <span className="min-w-0 flex-1">{pot.name}</span>
                    {selected ? (
                      <span
                        data-testid="savings-goal-account-mark"
                        aria-hidden
                        className="captain-status-positive flex size-6 shrink-0 items-center justify-center rounded-full border"
                      >
                        <Check className="size-3.5" strokeWidth={2.75} />
                      </span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </fieldset>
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
        {confirmingDelete ? (
          <>
            <p className="captain-type-meta">{copy.deleteConfirm}</p>
            <Button
              type="button"
              variant="destructive"
              className="h-11 captain-touch"
              disabled={busy}
              onClick={() => void remove()}
            >
              {copy.confirmDelete}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11 captain-touch"
              disabled={busy}
              onClick={() => setConfirmingDelete(false)}
            >
              {copy.cancel}
            </Button>
          </>
        ) : (
          <>
            {goal ? (
              <Button
                type="button"
                variant="outline"
                className={cn(
                  LOGBOOK_FORM_BTN_DESTRUCTIVE,
                  "h-11 w-full gap-2 captain-touch",
                )}
                disabled={busy}
                onClick={() => setConfirmingDelete(true)}
              >
                <Trash2 className="size-4" aria-hidden />
                {copy.delete}
              </Button>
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
          </>
        )}
      </div>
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
