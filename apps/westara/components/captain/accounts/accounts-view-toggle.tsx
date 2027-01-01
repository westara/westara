"use client";

import { CaptainViewTabs } from "@/components/captain/captain-view-tabs";
import type { AccountsListView } from "@/lib/captain/accounts/accounts-page-shared";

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

/** List · By owner · By bank. */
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
    <CaptainViewTabs
      className={className}
      testId="accounts-view"
      ariaLabel={viewAria}
      value={value}
      onChange={onChange}
      options={[
        { value: "list", label: viewList },
        ...(showOwner ? [{ value: "owner" as const, label: viewByOwner }] : []),
        ...(showBank ? [{ value: "bank" as const, label: viewByBank }] : []),
      ]}
    />
  );
}
