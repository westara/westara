"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useRadarCopy } from "@/hooks/use-radar-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type RadarHistoryRefreshLinkProps = {
  className?: string;
};

export function RadarHistoryRefreshLink({
  className,
}: RadarHistoryRefreshLinkProps) {
  const copy = useRadarCopy();
  const router = useRouter();
  const { toastCaptainError } = useCaptainErrorToast();
  const [refreshing, setRefreshing] = useState(false);

  async function refreshAllHistory() {
    await withBusy(setRefreshing, async () => {
      try {
        const body = await captainFetchJson<{ message?: string }>(
          "/api/momentum/history/refresh",
          { method: "POST" },
        );
        toast.success(copy.history.toastSuccess, { description: body.message });
        router.refresh();
      } catch (err) {
        toastCaptainError(copy.history.toastFailed, err, {
          fallbackMessage: copy.history.tryAgain,
        });
      }
    });
  }

  return (
    <button
      type="button"
      disabled={refreshing}
      aria-busy={refreshing}
      onClick={() => void refreshAllHistory()}
      className={cn(
        "captain-type-meta text-muted-foreground underline-offset-2 transition-colors hover:text-foreground hover:underline disabled:cursor-wait disabled:opacity-60",
        className,
      )}
    >
      {refreshing ? copy.history.refreshing : copy.history.refresh}
    </button>
  );
}
