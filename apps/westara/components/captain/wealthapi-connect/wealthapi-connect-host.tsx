"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { WealthapiConnectAssignSheet } from "@/components/captain/wealthapi-connect/wealthapi-connect-assign-sheet";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";

export function WealthapiConnectHost() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const connectionId = searchParams.get("wealthapiMap")?.trim() || null;

  return (
    <WealthapiConnectAssignSheet
      connectionId={connectionId}
      open={Boolean(connectionId)}
      onOpenChange={(next) => {
        if (next) return;
        const nextParams = new URLSearchParams(searchParams.toString());
        nextParams.delete("wealthapiMap");
        nextParams.delete("wealthapi");
        const qs = nextParams.toString();
        router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
        dispatchAccountsRowsRefresh();
      }}
    />
  );
}
