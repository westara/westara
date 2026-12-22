"use client";

import { useRouter } from "next/navigation";
import { useCallback, useRef } from "react";
import { useRadarCopy } from "@/hooks/use-radar-copy";
import { createRefreshSequencer } from "@/lib/captain/core/refresh-client-shared";
import {
  fetchWatchlistClient,
  warnWatchlistRefreshFailure,
} from "@/lib/captain/radar/watchlist-client-shared";
import type { WatchlistRow } from "@/lib/captain/radar/watchlist-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

type UseWatchlistRefreshOptions = {
  onRows: (rows: WatchlistRow[]) => void;
};

export function useWatchlistRefresh({ onRows }: UseWatchlistRefreshOptions) {
  const router = useRouter();
  const radarCopy = useRadarCopy();
  const sequencerRef = useRef(createRefreshSequencer());

  const refresh = useCallback(async () => {
    const sequencer = sequencerRef.current;
    return sequencer.run(async (requestId) => {
      try {
        const rows = await fetchWatchlistClient();
        if (!sequencer.isLatest(requestId)) return;
        onRows(rows);
        router.refresh();
      } catch (error) {
        if (!sequencer.isLatest(requestId)) return;
        warnWatchlistRefreshFailure(error);
        toast.message(radarCopy.watchlist.toasts.refreshFailed);
      }
    });
  }, [onRows, router, radarCopy.watchlist.toasts.refreshFailed]);

  return refresh;
}
