"use client";

import {
  MoreHorizontal,
  Radio,
  Swords,
  Trash2,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";
import { MobileListCard } from "@/components/captain/mobile-list-card";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { warRoomHrefForSymbol } from "@/lib/captain/ai/stock-intelligence-client-shared";
import { CAPTAIN_TOOLBAR_ICON_TRIGGER_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import { watchlistScanAge } from "@/lib/captain/radar/watchlist-list-shared";
import {
  watchlistScanKind,
  watchlistVerdictTone,
} from "@/lib/captain/radar/watchlist-scan-kind-shared";
import type { WatchlistRow } from "@/lib/captain/radar/watchlist-shared";
import { isInWatchlistShortlist } from "@/lib/captain/radar/watchlist-shortlist-shared";
import { cn } from "@/lib/utils";
import type { WatchlistPanelState } from "./use-watchlist-panel";
import { formatScannedRelative } from "./watchlist-panel-shared";

type WatchlistTableProps = Pick<
  WatchlistPanelState,
  | "copy"
  | "warCopy"
  | "formatLocale"
  | "scanTimestamps"
  | "displayedRows"
  | "selected"
  | "toggleSelect"
  | "openDeepScan"
  | "handleRemove"
>;

/** Mobile card list + desktop table (moved verbatim from WatchlistPanel). */
export function WatchlistTable({
  copy,
  warCopy,
  formatLocale,
  scanTimestamps,
  displayedRows,
  selected,
  toggleSelect,
  openDeepScan,
  handleRemove,
}: WatchlistTableProps) {
  function scannedHint(row: WatchlistRow): string | null {
    const at =
      scanTimestamps[row.symbol.toUpperCase()] ?? row.lastDeepScanAt ?? null;
    if (!at) return null;
    return copy.watchlist.scannedAt(formatScannedRelative(at, formatLocale));
  }

  function scanAgeChip(row: WatchlistRow) {
    const age = watchlistScanAge(
      scanTimestamps[row.symbol.toUpperCase()] ?? row.lastDeepScanAt,
    );
    if (age === "fresh") {
      return (
        <span className="rounded-full bg-emerald-500/10 px-1.5 py-0.5 text-xs font-medium text-emerald-800 dark:text-emerald-300">
          {copy.watchlist.scanAgeFresh}
        </span>
      );
    }
    if (age === "aging") {
      return (
        <span className="rounded-full bg-amber-500/10 px-1.5 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
          {copy.watchlist.scanAgeAging}
        </span>
      );
    }
    if (age === "stale") {
      return (
        <span className="rounded-full bg-[var(--captain-crimson)]/10 px-1.5 py-0.5 text-xs font-medium text-[var(--captain-crimson)]">
          {copy.watchlist.scanAgeStale}
        </span>
      );
    }
    return (
      <span className="rounded-full bg-muted/50 px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
        {copy.watchlist.scanAgeNone}
      </span>
    );
  }

  function momentumHint(row: WatchlistRow): string | null {
    if (row.momentumScore != null && Number.isFinite(row.momentumScore)) {
      const score = copy.watchlist.momentumScore(
        String(Math.round(row.momentumScore)),
      );
      const signal = row.momentumSignal ? ` · ${row.momentumSignal}` : "";
      return `${score}${signal}`;
    }
    return null;
  }

  function lastScanHint(row: WatchlistRow): string | null {
    if (row.lastHeadline) return row.lastHeadline;
    return null;
  }

  function statusChips(row: WatchlistRow, compact = false) {
    const kind = watchlistScanKind(row.lastScanResult);
    const tone = watchlistVerdictTone(row.lastVerdict);
    const label = row.lastVerdict
      ? warCopy.verdictLabels[row.lastVerdict]
      : null;
    return (
      <span className="inline-flex flex-wrap items-center gap-1">
        {label ? (
          <span
            className={cn(
              "inline-flex rounded-full px-1.5 py-0.5 text-xs font-medium",
              tone === "positive" &&
                "bg-emerald-500/12 text-emerald-800 dark:text-emerald-300",
              tone === "negative" &&
                "bg-[var(--captain-crimson)]/12 text-[var(--captain-crimson)]",
              tone === "neutral" && "bg-muted/60 text-muted-foreground",
            )}
          >
            {label}
          </span>
        ) : null}
        {!compact && kind ? (
          <span className="rounded-full bg-muted/50 px-1.5 py-0.5 font-mono text-xs uppercase tracking-wide text-muted-foreground">
            {kind === "pulse"
              ? copy.watchlist.scanSheet.kindPulse
              : copy.watchlist.scanSheet.kindDeep}
          </span>
        ) : null}
        {scanAgeChip(row)}
      </span>
    );
  }

  return (
    <>
      <ul
        className="captain-mobile-only divide-y divide-border/30"
        aria-label={copy.watchlist.listAria}
      >
        {displayedRows.map((row) => {
          const hint = scannedHint(row);
          const mom = momentumHint(row);
          const lastScan = lastScanHint(row);
          const checked = isInWatchlistShortlist(selected, row.symbol);
          return (
            <li key={row.id}>
              <MobileListCard
                className={cn(
                  "fleet-mobile-card--calm rounded-none border-0 p-0 shadow-none",
                  checked &&
                    "bg-[color-mix(in_srgb,var(--captain-gold)_4%,transparent)] shadow-[inset_2px_0_0_var(--captain-gold)]",
                )}
              >
                <div className="flex items-stretch gap-0">
                  <label className="captain-touch flex w-11 shrink-0 cursor-pointer items-start justify-center pt-4">
                    <input
                      type="checkbox"
                      className="size-4 rounded border-border accent-[var(--captain-gold)]"
                      checked={checked}
                      onChange={() => toggleSelect(row.symbol)}
                      aria-label={copy.watchlist.selectAria(row.symbol)}
                    />
                  </label>
                  <button
                    type="button"
                    className="captain-touch min-w-0 flex-1 px-1 py-3.5 text-left"
                    onClick={() => void openDeepScan([row.symbol], "full")}
                    aria-label={copy.watchlist.openScanAria(row.symbol)}
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-base font-semibold text-[var(--captain-gold)]">
                        {row.symbol}
                      </p>
                      <p className="mt-0.5 text-xs capitalize text-muted-foreground">
                        {copy.watchlist.assetClassLabel(row.assetClass)}
                      </p>
                      {mom ? (
                        <p className="mt-0.5 text-xs font-medium text-muted-foreground/90">
                          {mom}
                        </p>
                      ) : null}
                      <div className="mt-1">{statusChips(row, true)}</div>
                      {lastScan ? (
                        <p className="mt-0.5 line-clamp-1 captain-type-meta text-muted-foreground/85">
                          {lastScan}
                        </p>
                      ) : null}
                      {hint ? (
                        <p className="mt-0.5 font-mono text-xs text-muted-foreground/80">
                          {hint}
                        </p>
                      ) : null}
                      {row.notes ? (
                        <p className="mt-1.5 line-clamp-2 text-sm text-muted-foreground">
                          {row.notes}
                        </p>
                      ) : null}
                    </div>
                  </button>
                  <div className="flex shrink-0 items-start gap-0.5 pr-2 pt-2">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        type="button"
                        className={cn(
                          CAPTAIN_TOOLBAR_ICON_TRIGGER_CLASS,
                          "captain-touch border-0 bg-transparent",
                        )}
                        aria-label={copy.watchlist.moreActionsAria(row.symbol)}
                      >
                        <MoreHorizontal className="size-4" aria-hidden />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        className="min-w-[11rem]"
                      >
                        <DropdownMenuGroup>
                          <DropdownMenuItem
                            onClick={() =>
                              void openDeepScan([row.symbol], "pulse")
                            }
                          >
                            <Radio className="size-4 opacity-70" aria-hidden />
                            {copy.watchlist.pulse}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            onClick={() =>
                              void openDeepScan([row.symbol], "full")
                            }
                          >
                            <TrendingUp
                              className="size-4 opacity-70"
                              aria-hidden
                            />
                            {copy.watchlist.deepScan}
                          </DropdownMenuItem>
                          <DropdownMenuItem
                            render={
                              <Link
                                href={warRoomHrefForSymbol(row.symbol)}
                                scroll={false}
                              />
                            }
                          >
                            <Swords className="size-4 opacity-70" aria-hidden />
                            {copy.watchlist.openWarRoom}
                          </DropdownMenuItem>
                        </DropdownMenuGroup>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          aria-label={copy.watchlist.removeAria(row.symbol)}
                          onClick={() => void handleRemove(row.id, row.symbol)}
                        >
                          <Trash2 className="size-4 opacity-70" aria-hidden />
                          {copy.watchlist.remove}
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </div>
                </div>
              </MobileListCard>
            </li>
          );
        })}
      </ul>

      <div className="captain-desktop-only fleet-table-shell fleet-table-shell--calm overflow-x-auto rounded-none">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b border-border/30 text-left text-xs font-medium uppercase tracking-[0.12em] text-muted-foreground">
              <th className="w-10 px-3 py-2.5">
                <span className="sr-only">{copy.watchlist.columns.select}</span>
              </th>
              <th className="px-4 py-2.5">{copy.watchlist.columns.symbol}</th>
              <th className="px-4 py-2.5">{copy.watchlist.columns.class}</th>
              <th className="px-4 py-2.5">{copy.watchlist.columns.notes}</th>
              <th className="px-4 py-2.5">{copy.watchlist.columns.scan}</th>
              <th className="px-4 py-2.5 text-right">
                {copy.watchlist.columns.actions}
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border/25">
            {displayedRows.map((row) => {
              const hint = scannedHint(row);
              const mom = momentumHint(row);
              const lastScan = lastScanHint(row);
              const checked = isInWatchlistShortlist(selected, row.symbol);
              return (
                <tr
                  key={row.id}
                  className={cn(
                    "fleet-row fleet-row--calm",
                    checked &&
                      "bg-[color-mix(in_srgb,var(--captain-gold)_4%,transparent)] shadow-[inset_3px_0_0_var(--captain-gold)]",
                  )}
                >
                  <td className="px-3 py-3">
                    <label className="inline-flex size-10 cursor-pointer items-center justify-center">
                      <input
                        type="checkbox"
                        className="size-4 rounded border-border accent-[var(--captain-gold)]"
                        checked={checked}
                        onChange={() => toggleSelect(row.symbol)}
                        aria-label={copy.watchlist.selectAria(row.symbol)}
                      />
                    </label>
                  </td>
                  <td className="px-4 py-3">
                    <div className="space-y-0.5">
                      <span className="font-mono font-semibold text-[var(--captain-gold)]">
                        {row.symbol}
                      </span>
                      {mom ? (
                        <p className="captain-type-meta text-muted-foreground/85">
                          {mom}
                        </p>
                      ) : null}
                      <div>{statusChips(row)}</div>
                      {lastScan ? (
                        <p className="line-clamp-1 captain-type-meta text-muted-foreground/80">
                          {lastScan}
                        </p>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-3 capitalize text-muted-foreground">
                    {copy.watchlist.assetClassLabel(row.assetClass)}
                  </td>
                  <td className="max-w-xs truncate px-4 py-3 text-muted-foreground">
                    {row.notes ?? "—"}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex flex-col items-start gap-1">
                      <div className="flex flex-wrap gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="captain-touch h-10 gap-1 border-border/60 px-2.5 text-xs"
                          onClick={() =>
                            void openDeepScan([row.symbol], "pulse")
                          }
                          aria-label={copy.watchlist.pulseAria(row.symbol)}
                        >
                          <Radio className="size-3.5" aria-hidden />
                          {copy.watchlist.pulse}
                        </Button>
                        <Button
                          variant="gold"
                          type="button"
                          size="sm"
                          className="captain-touch h-10 gap-1.5 captain-bg-gold captain-bg-gold-hover captain-text-on-gold px-2.5 text-xs"
                          onClick={() =>
                            void openDeepScan([row.symbol], "full")
                          }
                          aria-label={copy.watchlist.deepScanAria(row.symbol)}
                        >
                          <TrendingUp className="size-3.5" aria-hidden />
                          {copy.watchlist.deepScan}
                        </Button>
                      </div>
                      {hint ? (
                        <span className="font-mono text-xs text-muted-foreground/75">
                          {hint}
                        </span>
                      ) : null}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-0.5">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="captain-touch size-10 p-0 text-muted-foreground hover:text-foreground"
                        render={
                          <Link
                            href={warRoomHrefForSymbol(row.symbol)}
                            scroll={false}
                          />
                        }
                        aria-label={copy.watchlist.openWarRoomAria(row.symbol)}
                      >
                        <Swords className="size-4" aria-hidden />
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="captain-touch size-10 p-0 text-muted-foreground hover:text-destructive"
                        onClick={() => void handleRemove(row.id, row.symbol)}
                        aria-label={copy.watchlist.removeAria(row.symbol)}
                      >
                        <Trash2 className="size-4" aria-hidden />
                      </Button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </>
  );
}
