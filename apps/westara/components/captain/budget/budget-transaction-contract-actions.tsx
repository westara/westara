"use client";

import { Button } from "@/components/ui/button";

const META_LINK_CLASS =
  "captain-touch captain-type-meta h-11 justify-start px-0 font-medium text-muted-foreground hover:bg-transparent hover:text-foreground sm:h-8";

type BudgetTransactionContractActionsProps = {
  linkedContractId: string | null;
  openLabel: string;
  unmarkLabel: string;
  markLabel: string;
  onOpen: () => void;
  onUnmark: () => void;
  onMark: () => void;
};

export function BudgetTransactionContractActions({
  linkedContractId,
  openLabel,
  unmarkLabel,
  markLabel,
  onOpen,
  onUnmark,
  onMark,
}: BudgetTransactionContractActionsProps) {
  if (linkedContractId) {
    return (
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className={META_LINK_CLASS}
          onClick={onOpen}
        >
          {openLabel}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className={META_LINK_CLASS}
          onClick={onUnmark}
        >
          {unmarkLabel}
        </Button>
      </div>
    );
  }

  return (
    <Button
      type="button"
      size="sm"
      variant="ghost"
      className={META_LINK_CLASS}
      onClick={onMark}
    >
      {markLabel}
    </Button>
  );
}
