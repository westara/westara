"use client";

import { useEffect, useState } from "react";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { budgetInboxPayeeDisplay } from "@/lib/captain/budget/budget-inbox-payee-display-shared";
import { flushBudgetOutbox } from "@/lib/captain/budget/budget-outbox-client";
import {
  type BudgetOutboxConflict,
  readBudgetOutboxConflicts,
  writeBudgetOutboxConflicts,
} from "@/lib/captain/budget/budget-outbox-conflict-shared";
import { getBudgetOutboxDb } from "@/lib/captain/budget/budget-outbox-db";
import {
  BUDGET_OUTBOX_DISCARDED_EVENT,
  type BudgetOutboxDiscardedDetail,
} from "@/lib/captain/budget/budget-outbox-shared";

import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

function ConflictFieldRow({
  deviceLabel,
  serverLabel,
  localValue,
  serverValue,
}: {
  deviceLabel: string;
  serverLabel: string;
  localValue: string | null | undefined;
  serverValue: string | null | undefined;
}) {
  if (!localValue && !serverValue) return null;
  const differs =
    localValue != null &&
    serverValue != null &&
    localValue.trim() !== serverValue.trim();

  return (
    <div
      className={cn(
        "grid gap-2 rounded-lg border px-3 py-2 text-sm sm:grid-cols-2",
        differs
          ? "border-[var(--captain-gold)]/30 bg-[var(--captain-gold)]/5"
          : "border-border/50 bg-card/30",
      )}
    >
      <div>
        <p className="captain-type-label text-muted-foreground">
          {deviceLabel}
        </p>
        <p className="mt-0.5 text-foreground">{localValue ?? "—"}</p>
      </div>
      <div>
        <p className="captain-type-label text-muted-foreground">
          {serverLabel}
        </p>
        <p className="mt-0.5 text-foreground">{serverValue ?? "—"}</p>
      </div>
    </div>
  );
}

function formatConflictAmount(
  amount: number | undefined,
  formatAmount: (value: number) => string,
): string | null {
  if (amount == null || !Number.isFinite(amount)) return null;
  return formatAmount(amount);
}

export function BudgetOutboxConflictSheet() {
  const budgetCopy = useBudgetCopy();
  const { money } = useFormatBaseMoney();
  const conflictCopy = budgetCopy.outbox.conflict;
  const [open, setOpen] = useState(false);
  const [conflicts, setConflicts] = useState<BudgetOutboxConflict[]>([]);

  useEffect(() => {
    const sync = () => {
      const next = readBudgetOutboxConflicts();
      setConflicts(next);
      setOpen(next.length > 0);
    };
    sync();
    window.addEventListener("captain:budget-outbox-conflict", sync);
    return () =>
      window.removeEventListener("captain:budget-outbox-conflict", sync);
  }, []);

  async function discardConflict(entryId: number) {
    const current = conflicts.find((item) => item.entryId === entryId);
    const database = getBudgetOutboxDb();
    await database.queue.delete(entryId);
    const next = conflicts.filter((item) => item.entryId !== entryId);
    writeBudgetOutboxConflicts(next);
    setConflicts(next);
    if (next.length === 0) setOpen(false);
    const operation = current?.operation;
    if (
      operation &&
      (operation.kind === "patch" || operation.kind === "delete")
    ) {
      const detail: BudgetOutboxDiscardedDetail = {
        id: operation.id,
        payee: current?.serverPayee,
        amount: current?.serverAmount,
        category: current?.serverCategory,
        flow: current?.serverFlow,
      };
      window.dispatchEvent(
        new CustomEvent(BUDGET_OUTBOX_DISCARDED_EVENT, { detail }),
      );
    }
    toast.message(conflictCopy.toast.discarded);
  }

  async function retryConflict(entryId: number) {
    const database = getBudgetOutboxDb();
    const entry = await database.queue.get(entryId);
    if (!entry) {
      await discardConflict(entryId);
      return;
    }
    await flushBudgetOutbox({ retryEntryId: entryId });
    const stillQueued = await database.queue.get(entryId);
    if (stillQueued) {
      toast.message(conflictCopy.toast.stillSyncing);
      return;
    }
    const remaining = conflicts.filter((item) => item.entryId !== entryId);
    writeBudgetOutboxConflicts(remaining);
    setConflicts(remaining);
    toast.success(conflictCopy.toast.synced);
    if (remaining.length === 0) setOpen(false);
  }

  const conflict = conflicts[0];
  const hasFieldDiff =
    conflict &&
    (conflict.localPayee != null ||
      conflict.serverPayee != null ||
      conflict.localAmount != null ||
      conflict.serverAmount != null);

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => {
        if (next) {
          setOpen(true);
          return;
        }
        if (conflicts.length > 0) return;
        setOpen(false);
      }}
    >
      <SheetContent
        side="bottom"
        dismiss="drag"
        className="captain-trade-sheet flex max-h-[85dvh] flex-col gap-0 rounded-t-2xl px-0 pb-0"
      >
        <SheetHeader className="shrink-0 space-y-1 border-b border-border/30 px-6 py-5 pr-12">
          <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
            {conflictCopy.title}
          </SheetTitle>
          <SheetDescription className="captain-type-meta text-muted-foreground">
            {conflictCopy.description}
          </SheetDescription>
        </SheetHeader>

        {conflict ? (
          <div className="space-y-3 overflow-y-auto px-5 py-4">
            <p className="text-sm text-muted-foreground">{conflict.message}</p>
            {hasFieldDiff ? (
              <div className="space-y-2">
                <ConflictFieldRow
                  deviceLabel={conflictCopy.deviceField(
                    conflictCopy.fields.payee,
                  )}
                  serverLabel={conflictCopy.serverField(
                    conflictCopy.fields.payee,
                  )}
                  localValue={
                    budgetInboxPayeeDisplay(conflict.localPayee).title ||
                    conflict.localPayee
                  }
                  serverValue={
                    budgetInboxPayeeDisplay(conflict.serverPayee).title ||
                    conflict.serverPayee
                  }
                />
                <ConflictFieldRow
                  deviceLabel={conflictCopy.deviceField(
                    conflictCopy.fields.amount,
                  )}
                  serverLabel={conflictCopy.serverField(
                    conflictCopy.fields.amount,
                  )}
                  localValue={formatConflictAmount(conflict.localAmount, money)}
                  serverValue={formatConflictAmount(
                    conflict.serverAmount,
                    money,
                  )}
                />
                <ConflictFieldRow
                  deviceLabel={conflictCopy.deviceField(
                    conflictCopy.fields.category,
                  )}
                  serverLabel={conflictCopy.serverField(
                    conflictCopy.fields.category,
                  )}
                  localValue={
                    conflict.localCategory
                      ? budgetCopy.categoryDisplayLabel(conflict.localCategory)
                      : null
                  }
                  serverValue={
                    conflict.serverCategory
                      ? budgetCopy.categoryDisplayLabel(conflict.serverCategory)
                      : null
                  }
                />
              </div>
            ) : null}
          </div>
        ) : null}

        <SheetFooter className="shrink-0 gap-2 border-t border-border/50 px-5 py-4 sm:flex-col">
          <CaptainDecisionRow>
            <Button
              type="button"
              variant="outline"
              className="captain-touch min-h-11"
              onClick={() => conflict && void discardConflict(conflict.entryId)}
            >
              {conflictCopy.useServer}
            </Button>
            <Button
              type="button"
              variant="gold"
              className="captain-touch min-h-11"
              onClick={() => conflict && void retryConflict(conflict.entryId)}
            >
              {conflictCopy.keepMine}
            </Button>
          </CaptainDecisionRow>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
