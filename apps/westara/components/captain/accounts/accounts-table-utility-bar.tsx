"use client";

import type { ReactNode } from "react";

import { AccountsViewToggle } from "@/components/captain/accounts/accounts-view-toggle";
import type { AccountsListView } from "@/lib/captain/accounts/accounts-page-shared";

type AccountsTableUtilityBarProps = {
  showViewToggle: boolean;
  layoutView: AccountsListView;
  onChangeView: (view: AccountsListView) => void;
  viewAria: string;
  viewList: string;
  viewByOwner: string;
  viewByBank: string;
  canGroupByOwner: boolean;
  canGroupByBank: boolean;
  sliceFilter: ReactNode;
};

/** Quiet table utility bar bonded above the Accounts list (view tabs + active slice). */
export function AccountsTableUtilityBar({
  showViewToggle,
  layoutView,
  onChangeView,
  viewAria,
  viewList,
  viewByOwner,
  viewByBank,
  canGroupByOwner,
  canGroupByBank,
  sliceFilter,
}: AccountsTableUtilityBarProps) {
  if (!sliceFilter && !showViewToggle) return null;

  return (
    <div
      className="accounts-table-utility-bar mt-2 mb-3.5 flex flex-col gap-2 md:mt-0 md:mb-1 md:flex-row md:items-end md:justify-between md:gap-4"
      data-testid="accounts-table-utility-bar"
    >
      {showViewToggle ? (
        <AccountsViewToggle
          className="order-2 md:order-1 md:shrink-0"
          value={layoutView}
          onChange={onChangeView}
          viewAria={viewAria}
          viewList={viewList}
          viewByOwner={viewByOwner}
          viewByBank={viewByBank}
          showOwner={canGroupByOwner}
          showBank={canGroupByBank}
        />
      ) : null}
      {sliceFilter ? (
        <div className="order-1 min-w-0 md:order-2 md:ml-auto">
          {sliceFilter}
        </div>
      ) : null}
    </div>
  );
}
