"use client";

import { Radar, Star, Swords } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useId, useMemo, useState } from "react";

import { FleetEmptyState } from "@/components/captain/fleet-empty-state";
import { RadarScanTable } from "@/components/captain/radar-scan-table";
import { WatchlistPanel } from "@/components/captain/watchlist-panel";
import { useRadarCopy } from "@/hooks/use-radar-copy";
import { useWarRoomCopy } from "@/hooks/use-war-room-copy";
import type { RadarXaiConnectionStatus } from "@/lib/captain/ai/stock-intelligence-status-shared";
import type { RadarPageData } from "@/lib/captain/radar/radar-shared";
import {
  parseRadarTab,
  type RadarTabId,
  radarTabIndex,
} from "@/lib/captain/radar/radar-tab-shared";
import type { WatchlistRow } from "@/lib/captain/radar/watchlist-shared";
import { cn } from "@/lib/utils";

function WarRoomLoadingPlaceholder() {
  const copy = useWarRoomCopy();
  return (
    <div
      className="rounded-xl border border-border/70 bg-card/20 px-4 py-12 text-center text-sm text-muted-foreground"
      role="status"
    >
      {copy.radarTabs.loading}
    </div>
  );
}

const StockWarRoomPanel = dynamic(
  () =>
    import("@/components/captain/intelligence/stock-war-room-panel").then(
      (m) => m.StockWarRoomPanel,
    ),
  {
    loading: () => <WarRoomLoadingPlaceholder />,
  },
);

type RadarPageClientProps = {
  scan: RadarPageData;
  watchlist: WatchlistRow[];
  captainName: string;
  xaiStatus: RadarXaiConnectionStatus;
  initialTab?: RadarTabId;
  initialSymbol?: string;
  initialWarRoomSymbols?: string[];
};

export function RadarPageClient({
  scan,
  watchlist,
  captainName,
  xaiStatus,
  initialTab = "scan",
  initialSymbol,
  initialWarRoomSymbols,
}: RadarPageClientProps) {
  const copy = useWarRoomCopy();
  const radarCopy = useRadarCopy();
  const router = useRouter();
  const searchParams = useSearchParams();
  const tabListId = useId();

  const [scanning, setScanning] = useState(false);
  const [liveScoredCount, setLiveScoredCount] = useState<number | null>(null);

  const activeTab = parseRadarTab(searchParams.get("tab"), initialTab);

  const tabs = useMemo(
    () =>
      [
        {
          id: "scan" as const,
          label: copy.radarTabs.scan,
          shortLabel: copy.radarTabs.scanShort,
          icon: Radar,
        },
        {
          id: "watchlist" as const,
          label: copy.radarTabs.watchlist,
          shortLabel: copy.radarTabs.watchlistShort,
          icon: Star,
        },
        {
          id: "war-room" as const,
          label: copy.radarTabs.warRoom,
          shortLabel: copy.radarTabs.warRoomShort,
          icon: Swords,
        },
      ] as const,
    [copy.radarTabs],
  );

  const setTab = useCallback(
    (next: RadarTabId) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === "scan") {
        params.delete("tab");
      } else {
        params.set("tab", next);
      }
      const qs = params.toString();
      router.replace(qs ? `/radar?${qs}` : "/radar", { scroll: false });
    },
    [router, searchParams],
  );

  const { rows, accounts, meta } = scan;

  const scanTabBadge = useMemo(() => {
    return radarCopy.scan.formatScanTabBadge({
      scanning,
      scoredCount: liveScoredCount ?? meta.scoredCount,
      totalCount: meta.scannedCount,
    });
  }, [
    radarCopy,
    scanning,
    liveScoredCount,
    meta.scoredCount,
    meta.scannedCount,
  ]);

  return (
    <div className="radar-page-calm fleet-stagger">
      <div
        role="tablist"
        aria-label={copy.radarTabs.tablistAria}
        id={tabListId}
        className="radar-tabs min-w-0 w-full"
        data-tab-index={radarTabIndex(activeTab)}
      >
        <span className="radar-tabs__thumb" aria-hidden />
        {tabs.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          const tabId = `${tabListId}-${item.id}`;
          return (
            <button
              key={item.id}
              id={tabId}
              type="button"
              role="tab"
              aria-selected={isActive}
              aria-controls={`${tabListId}-${item.id}-panel`}
              tabIndex={isActive ? 0 : -1}
              onClick={() => setTab(item.id)}
              title={item.label}
              className={cn(
                "captain-touch radar-tab flex min-w-0 flex-col items-center justify-center gap-1 px-1 py-2.5 text-[0.8125rem] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--captain-gold)]/40 sm:flex-row sm:gap-1.5 sm:px-2 sm:py-2 sm:text-sm",
                isActive
                  ? "radar-tab--active text-foreground"
                  : "text-foreground/70 hover:text-foreground",
              )}
            >
              <span className="flex min-w-0 items-center justify-center gap-1">
                <Icon className="size-3.5 shrink-0 sm:size-4" aria-hidden />
                <span className="truncate">
                  <span className="sm:hidden">{item.shortLabel}</span>
                  <span className="hidden sm:inline">{item.label}</span>
                </span>
                {item.id === "watchlist" && watchlist.length > 0 ? (
                  <span className="shrink-0 font-mono text-xs tabular-nums opacity-70 sm:hidden">
                    {watchlist.length}
                  </span>
                ) : null}
              </span>
              {item.id === "scan" && scanTabBadge ? (
                <span
                  className={cn(
                    "radar-tab-badge max-w-full truncate font-mono text-xs tabular-nums sm:shrink-0 sm:text-xs",
                    scanning && "radar-tab-badge--active",
                  )}
                >
                  {scanTabBadge}
                </span>
              ) : null}
              {item.id === "watchlist" && watchlist.length > 0 ? (
                <span className="hidden shrink-0 font-mono text-xs tabular-nums opacity-70 sm:inline">
                  {watchlist.length}
                </span>
              ) : null}
            </button>
          );
        })}
      </div>

      {!(activeTab === "scan" && !meta.hasFleetData) ? (
        <p className="captain-type-meta mt-2 text-muted-foreground sm:mt-2.5">
          {activeTab === "scan"
            ? copy.radarTabs.scanEngine
            : activeTab === "watchlist"
              ? copy.radarTabs.watchlistEngine
              : copy.radarTabs.warRoomEngine}
        </p>
      ) : null}

      {activeTab === "scan" ? (
        <div
          role="tabpanel"
          id={`${tabListId}-scan-panel`}
          aria-labelledby={`${tabListId}-scan`}
          className="mt-3"
        >
          {!meta.hasFleetData ? (
            <FleetEmptyState />
          ) : (
            <RadarScanTable
              rows={rows}
              accounts={accounts}
              meta={meta}
              scanning={scanning}
              onScanningChange={setScanning}
              onScoredCountChange={setLiveScoredCount}
            />
          )}
        </div>
      ) : null}

      {activeTab === "watchlist" ? (
        <div
          role="tabpanel"
          id={`${tabListId}-watchlist-panel`}
          aria-labelledby={`${tabListId}-watchlist`}
          className="mt-3"
        >
          <WatchlistPanel
            initialRows={watchlist}
            captainName={captainName}
            xaiStatus={xaiStatus}
          />
        </div>
      ) : null}

      {activeTab === "war-room" ? (
        <div
          role="tabpanel"
          id={`${tabListId}-war-room-panel`}
          aria-labelledby={`${tabListId}-war-room`}
          className="mt-3"
        >
          <StockWarRoomPanel
            key={
              initialWarRoomSymbols?.join(",") ||
              initialSymbol?.trim().toUpperCase() ||
              "war-room-default"
            }
            captainName={captainName}
            xaiStatus={xaiStatus}
            initialSymbol={initialSymbol}
            initialSymbols={initialWarRoomSymbols}
          />
        </div>
      ) : null}
    </div>
  );
}
