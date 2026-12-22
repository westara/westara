"use client";

import { useSearchParams } from "next/navigation";

import {
  AccountsContentSkeleton,
  CaptainPageLoadingShell,
} from "@/components/captain/captain-loading-skeletons";
import {
  accountsSurfaceForQuery,
  parseAccountsSlice,
} from "@/lib/captain/accounts/accounts-slice-shared";

/** Sync. Konten and Sachwerte share this route; the query picks the shape. */
export default function AccountsLoading() {
  const params = useSearchParams();
  const illiquid =
    accountsSurfaceForQuery(
      params.get("view"),
      parseAccountsSlice(params.get("slice")),
    ) === "illiquid";

  if (illiquid) {
    return (
      <CaptainPageLoadingShell
        actionShape="booking"
        showSubline
        className="sachwerte-page"
      >
        <AccountsContentSkeleton variant="illiquid" />
      </CaptainPageLoadingShell>
    );
  }

  return (
    <CaptainPageLoadingShell actionCount={2}>
      <AccountsContentSkeleton />
    </CaptainPageLoadingShell>
  );
}
