"use client";

import { useMemo, useState } from "react";

import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { Button } from "@/components/ui/button";
import { useBudgetAutopilotCopy } from "@/hooks/use-budget-autopilot-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import {
  groupExactDuplicateBudgetRules,
  pickBudgetRuleDuplicateKeeper,
} from "@/lib/captain/budget/budget-rule-conflicts-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";

type BudgetRulesDuplicatesSheetProps = {
  open: boolean;
  rules: BudgetRuleRow[];
  deletingId: string | null;
  onOpenChange: (open: boolean) => void;
  onRemoveDuplicate: (removeId: string) => Promise<void>;
};

export function BudgetRulesDuplicatesSheet({
  open,
  rules,
  deletingId,
  onOpenChange,
  onRemoveDuplicate,
}: BudgetRulesDuplicatesSheetProps) {
  const autopilotCopy = useBudgetAutopilotCopy();
  const budgetCopy = useBudgetCopy();
  const groups = useMemo(() => groupExactDuplicateBudgetRules(rules), [rules]);
  const [pending, setPending] = useState<{
    keep: BudgetRuleRow;
    remove: BudgetRuleRow;
  } | null>(null);

  return (
    <>
      <BudgetSheet open={open} onOpenChange={onOpenChange} dismiss="drag">
        <BudgetSheetHeader title={autopilotCopy.checkDuplicatesTitle} />
        <BudgetSheetBody>
          {groups.length === 0 ? (
            <p className="captain-type-meta text-muted-foreground">
              {autopilotCopy.checkDuplicatesEmpty}
            </p>
          ) : (
            <ul
              className="space-y-3"
              data-testid="budget-rules-duplicates-list"
            >
              {groups.map((group) => {
                const keep = pickBudgetRuleDuplicateKeeper(group);
                const extras = group.filter((row) => row.id !== keep.id);
                return (
                  <li
                    key={keep.id}
                    className="rounded-lg border border-border/45 px-3 py-2.5"
                  >
                    <p className="text-sm font-medium text-foreground">
                      {autopilotCopy.checkDuplicatesGroup(
                        keep.payeeContains,
                        budgetCopy.categoryLabel(keep.category),
                      )}
                    </p>
                    <p className="mt-0.5 captain-type-meta text-muted-foreground">
                      {autopilotCopy.chipFlowLabel(keep.flow)} ·{" "}
                      {autopilotCopy.duplicatePill}
                    </p>
                    <div className="mt-2 flex flex-col gap-1.5">
                      {extras.map((extra) => (
                        <Button
                          key={extra.id}
                          type="button"
                          variant="outline"
                          size="sm"
                          className="captain-touch h-9 justify-start"
                          disabled={deletingId === extra.id}
                          data-testid={`budget-rules-duplicates-remove-${extra.id}`}
                          onClick={() => setPending({ keep, remove: extra })}
                        >
                          {autopilotCopy.duplicateRemove}:{" "}
                          <span translate="no">{extra.payeeContains}</span>
                        </Button>
                      ))}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </BudgetSheetBody>
        <BudgetSheetFooter>
          <Button
            type="button"
            variant="outline"
            className="captain-touch h-11 w-full sm:h-10"
            onClick={() => onOpenChange(false)}
          >
            {autopilotCopy.duplicateExistsCancel}
          </Button>
        </BudgetSheetFooter>
      </BudgetSheet>

      <CaptainConfirmDialog
        open={pending != null}
        onOpenChange={(next) => {
          if (!next) setPending(null);
        }}
        title={autopilotCopy.duplicateRemoveConfirmTitle}
        description={
          pending
            ? autopilotCopy.duplicateRemoveConfirmDescription(
                pending.remove.payeeContains,
                pending.keep.payeeContains,
              )
            : null
        }
        cancelLabel={autopilotCopy.duplicateExistsCancel}
        confirmLabel={autopilotCopy.duplicateRemoveConfirm}
        variant="destructive"
        loading={pending != null && deletingId === pending.remove.id}
        onConfirm={() => {
          if (!pending) return;
          const removeId = pending.remove.id;
          void onRemoveDuplicate(removeId).finally(() => setPending(null));
        }}
      />
    </>
  );
}
