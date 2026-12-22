"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import {
  type Dispatch,
  type SetStateAction,
  useCallback,
  useEffect,
  useRef,
} from "react";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import { createRefreshSequencer } from "@/lib/captain/core/refresh-client-shared";
import {
  fetchFleetHoldingsClient,
  warnFleetHoldingsRefreshFailure,
} from "@/lib/captain/fleet/fleet-holdings-client-shared";
import {
  type FleetRow,
  fleetRowsMembershipKey,
  mergeFleetRowsById,
} from "@/lib/captain/fleet/fleet-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

type UseFleetDataRefreshOptions = {
  setRows: Dispatch<SetStateAction<FleetRow[]>>;
  /** The rows the server rendered, for `onlyIfChanged`. */
  serverRows: readonly FleetRow[];
};

export type FleetDataRefreshOptions = {
  /**
   * Page open: the live holdings only heal a stale server cache. When they
   * hold the same positions as the server sent, apply them (fresh prices) and
   * skip the full page redraw and the bar stats reload.
   */
  onlyIfChanged?: boolean;
};

export function useFleetDataRefresh({
  setRows,
  serverRows,
}: UseFleetDataRefreshOptions) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const fleetCopy = useFleetCopy();
  const sequencerRef = useRef(createRefreshSequencer());
  const serverRowsRef = useRef(serverRows);
  useEffect(() => {
    serverRowsRef.current = serverRows;
  }, [serverRows]);

  const refresh = useCallback(
    async (options: FleetDataRefreshOptions = {}) => {
      const sequencer = sequencerRef.current;
      return sequencer.run(async (requestId) => {
        try {
          const rows = await fetchFleetHoldingsClient();
          if (!sequencer.isLatest(requestId)) return;
          setRows((prev) => mergeFleetRowsById(rows, prev));
          if (
            options.onlyIfChanged &&
            fleetRowsMembershipKey(rows) ===
              fleetRowsMembershipKey(serverRowsRef.current)
          ) {
            return;
          }
          invalidateCaptainBarStats(queryClient);
          router.refresh();
        } catch (error) {
          if (!sequencer.isLatest(requestId)) return;
          warnFleetHoldingsRefreshFailure(error);
          toast.message(fleetCopy.toast.dataRefreshFailed);
        }
      });
    },
    [setRows, queryClient, router, fleetCopy.toast.dataRefreshFailed],
  );

  return refresh;
}
