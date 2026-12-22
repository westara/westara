"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useRef } from "react";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import {
  fetchAccountsSettingsClient,
  warnAccountsRefreshFailure,
} from "@/lib/captain/accounts/accounts-client-shared";
import { invalidateAccountsPickerCache } from "@/lib/captain/accounts/accounts-picker-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import { createRefreshSequencer } from "@/lib/captain/core/refresh-client-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

type UseAccountsRefreshOptions = {
  onRows: (rows: AccountSettingsRow[]) => void;
};

export function useAccountsRefresh({ onRows }: UseAccountsRefreshOptions) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const accountsCopy = useAccountsCopy();
  const sequencerRef = useRef(createRefreshSequencer());

  const refresh = useCallback(async () => {
    const sequencer = sequencerRef.current;
    return sequencer.run(async (requestId) => {
      try {
        const rows = await fetchAccountsSettingsClient();
        if (!sequencer.isLatest(requestId)) return;
        onRows(rows);
        invalidateAccountsPickerCache();
        invalidateCaptainBarStats(queryClient);
        router.refresh();
      } catch (error) {
        if (!sequencer.isLatest(requestId)) return;
        warnAccountsRefreshFailure(error);
        toast.message(accountsCopy.form.toast.refreshFailed);
      }
    });
  }, [onRows, queryClient, router, accountsCopy.form.toast.refreshFailed]);

  return refresh;
}
