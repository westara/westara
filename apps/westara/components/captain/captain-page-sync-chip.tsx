"use client";

import { Loader2, RefreshCw } from "lucide-react";
import type { ReactNode } from "react";

import { CaptainStatusDot } from "@/components/captain/status-pill";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useCanHover } from "@/hooks/use-can-hover";
import type { CaptainStatusTone } from "@/lib/captain/core/status-pill-shared";

type CaptainPageSyncChipProps = {
  /** Short visible label, e.g. "eToro · 3 Banken". */
  label: string;
  /** Full prices, FX, banks, and people. */
  detail: ReactNode;
  /** Accessible name for the detail control. */
  detailLabel: string;
  tone: CaptainStatusTone;
  onRefresh?: () => void;
  refreshLabel?: string;
  refreshBusy?: boolean;
  /** While a fetch is running, the refresh control reopens its progress. */
  onRefreshWhileBusy?: () => void;
};

/**
 * Header status: dot + short label + refresh. The long line opens on hover
 * (fine pointer) or tap (touch).
 */
export function CaptainPageSyncChip({
  label,
  detail,
  detailLabel,
  tone,
  onRefresh,
  refreshLabel,
  refreshBusy = false,
  onRefreshWhileBusy,
}: CaptainPageSyncChipProps) {
  const canHover = useCanHover();
  const main = (
    <>
      <CaptainStatusDot tone={tone} className="shrink-0" />
      <span className="captain-page-sync-chip__label captain-type-meta">
        {label}
      </span>
    </>
  );

  return (
    <div className="captain-page-sync-chip" data-testid="page-sync-chip">
      {canHover ? (
        <Tooltip>
          <TooltipTrigger
            render={
              <button
                type="button"
                className="captain-page-sync-chip__main captain-focus-ring"
                aria-label={detailLabel}
              />
            }
          >
            {main}
          </TooltipTrigger>
          <TooltipContent variant="panel" side="bottom" align="end" hideArrow>
            <div className="captain-page-sync-chip__detail">{detail}</div>
          </TooltipContent>
        </Tooltip>
      ) : (
        <Popover>
          <PopoverTrigger
            type="button"
            className="captain-page-sync-chip__main captain-focus-ring"
            aria-label={detailLabel}
          >
            {main}
          </PopoverTrigger>
          <PopoverContent
            align="end"
            side="bottom"
            className="w-auto max-w-[min(20rem,calc(100vw-2rem))] p-2"
          >
            <div className="captain-page-sync-chip__detail">{detail}</div>
          </PopoverContent>
        </Popover>
      )}
      {onRefresh && refreshLabel ? (
        <button
          type="button"
          className="captain-page-sync-chip__refresh captain-focus-ring"
          disabled={refreshBusy && !onRefreshWhileBusy}
          aria-label={refreshLabel}
          aria-busy={refreshBusy || undefined}
          onClick={() => {
            if (refreshBusy) onRefreshWhileBusy?.();
            else onRefresh?.();
          }}
        >
          {refreshBusy ? (
            <Loader2
              className="size-3.5 animate-spin motion-reduce:animate-none"
              aria-hidden
            />
          ) : (
            <RefreshCw className="size-3.5" aria-hidden />
          )}
        </button>
      ) : null}
    </div>
  );
}
