"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import {
  postFleetHeal,
  postFleetRebuild,
} from "@/lib/captain/fleet/fleet-api-client";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

export function useFleetReconcile() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const fleetCopy = useFleetCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const [reconciling, setReconciling] = useState(false);
  const [rebuilding, setRebuilding] = useState(false);

  const healDrift = useCallback(async () => {
    await withBusy(setReconciling, async () => {
      try {
        const data = await postFleetHeal();
        const healed = data.healed ?? 0;
        const remaining = data.remaining ?? 0;

        if (healed > 0) {
          toast.success(fleetCopy.toast.fleetSynced, {
            description: fleetCopy.toast.healedDescription(healed),
          });
        } else if ((data.scanned?.mismatchCount ?? 0) === 0) {
          toast.success(fleetCopy.toast.fleetInSync, {
            description: fleetCopy.toast.fleetInSyncDescription,
          });
        } else if (remaining > 0) {
          toast.warning(fleetCopy.toast.someDriftRemains, {
            description: fleetCopy.toast.someDriftRemainsDescription(remaining),
          });
        } else {
          toast.info(fleetCopy.toast.noHealableDrift, {
            description: fleetCopy.toast.noHealableDriftDescription,
          });
        }

        invalidateCaptainBarStats(queryClient);
        router.refresh();
      } catch (error) {
        toastCaptainError(fleetCopy.toast.couldNotReconcile, error);
      }
    });
  }, [fleetCopy, queryClient, router, toastCaptainError]);

  const rebuildAll = useCallback(async () => {
    await withBusy(setRebuilding, async () => {
      try {
        await postFleetRebuild({ backfill: true });
        toast.success(fleetCopy.toast.rebuiltFromLogbook);
        invalidateCaptainBarStats(queryClient);
        router.refresh();
      } catch (error) {
        toastCaptainError(fleetCopy.toast.couldNotRebuild, error);
      }
    });
  }, [fleetCopy, queryClient, router, toastCaptainError]);

  return {
    reconciling,
    rebuilding,
    healDrift,
    rebuildAll,
  };
}
