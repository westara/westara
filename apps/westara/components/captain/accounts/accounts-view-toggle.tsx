"use client";

import type { AccountsListView } from "@/lib/captain/accounts/accounts-page-shared";
import { cn } from "@/lib/utils";

type AccountsViewToggleProps = {
  value: AccountsListView;
  onChange: (view: AccountsListView) => void;
  viewAria: string;
  viewList: string;
  viewByOwner: string;
  viewByBank: string;
  showOwner: boolean;
  showBank: boolean;
  className?: string;
};

/**
 * Unified table-top view switch (List · By owner · By bank).
 * Quiet hairline underline tabs on desktop; neutral 44px pill on phones.
 */
export function AccountsViewToggle({
  value,
  onChange,
  viewAria,
  viewList,
  viewByOwner,
  viewByBank,
  showOwner,
  showBank,
  className,
}: AccountsViewToggleProps) {
  return (
    <fieldset
      aria-label={viewAria}
      className={cn("m-0 w-full min-w-0 border-0 p-0 md:w-auto", className)}
      data-testid="accounts-view-toggle"
    >
      <legend className="sr-only">{viewAria}</legend>
      {/* Border on the inner track. A bordered fieldset draws a square
          legend line through the radius on iOS. */}
      <div className="accounts-view-toggle__track flex w-full min-w-0 items-center gap-1 rounded-full p-1 md:inline-flex md:w-auto md:gap-5 md:rounded-none md:p-0">
        <ViewOptionButton
          pressed={value === "list"}
          label={viewList}
          testId="accounts-view-list"
          onClick={() => onChange("list")}
        />
        {showOwner ? (
          <ViewOptionButton
            pressed={value === "owner"}
            label={viewByOwner}
            testId="accounts-view-owner"
            onClick={() => onChange("owner")}
          />
        ) : null}
        {showBank ? (
          <ViewOptionButton
            pressed={value === "bank"}
            label={viewByBank}
            testId="accounts-view-bank"
            onClick={() => onChange("bank")}
          />
        ) : null}
      </div>
    </fieldset>
  );
}

function ViewOptionButton({
  pressed,
  label,
  testId,
  onClick,
}: {
  pressed: boolean;
  label: string;
  testId: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      data-testid={testId}
      onClick={onClick}
      className={cn(
        "accounts-view-toggle__btn captain-touch captain-focus-ring min-h-11 min-w-0 flex-1 truncate rounded-full px-3 text-sm font-medium",
        "md:h-9 md:min-h-9 md:flex-none md:rounded-none md:px-0.5 md:pb-2 md:pt-1 md:text-[0.8125rem]",
      )}
    >
      {label}
    </button>
  );
}
