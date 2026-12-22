"use client";

import { Link2 } from "lucide-react";

import { CaptainStatusPill } from "@/components/captain/status-pill";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import {
  accountConnectionBadge,
  accountConnectionUsesBtcWatchCopy,
  formatAisLinkedRemoteAria,
} from "@/lib/captain/accounts/accounts-settings-shared";
import { captainStatusIconClass } from "@/lib/captain/core/status-pill-shared";
import { cn } from "@/lib/utils";

const CONNECTION_ICON_CLASS = "size-4 shrink-0";

type AccountConnectionBadgeProps = {
  connectionStatus: string | null | undefined;
  /** Drives bank vs chain copy (never “Bank-Link” on BTC). */
  accountType?: string | null;
  className?: string;
  /** Slightly denser chip for table rows. */
  compact?: boolean;
  aisRemoteCount?: number;
  aisRemoteLabels?: readonly string[];
};

/**
 * Whisper connected mark: emerald link icon (no extra status dot, no text).
 * Reused on Accounts Konto column and Fleet → BTC wallet column.
 */
export function AccountConnectedIconMark({
  ariaLabel,
  className,
}: {
  ariaLabel: string;
  className?: string;
}) {
  return (
    <span
      role="img"
      className={cn(
        "inline-flex shrink-0 items-center",
        captainStatusIconClass("ok"),
        className,
      )}
      aria-label={ariaLabel}
      title={ariaLabel}
    >
      <Link2 className={CONNECTION_ICON_CLASS} aria-hidden />
    </span>
  );
}

/** Same mark as connected: muted/amber slashed link (no extra status dot). */
export function AccountDisconnectedIconMark({
  ariaLabel,
  className,
  tone = "idle",
  /** Typ column only. Quieter than a real disconnect so a manual book is not a fault. */
  whisper = false,
}: {
  ariaLabel: string;
  className?: string;
  tone?: "idle" | "warn";
  whisper?: boolean;
}) {
  return (
    <span
      role="img"
      className={cn(
        "inline-flex shrink-0 items-center",
        whisper ? "text-muted-foreground/35" : captainStatusIconClass(tone),
        className,
      )}
      aria-label={ariaLabel}
      title={ariaLabel}
    >
      <span className="relative inline-flex size-4 shrink-0" aria-hidden>
        <Link2 className={CONNECTION_ICON_CLASS} />
        <span
          className={cn(
            "pointer-events-none absolute top-1/2 left-1/2 h-px w-[1.15rem] -translate-x-1/2 -translate-y-1/2 rotate-[-40deg]",
            whisper ? "bg-muted-foreground/55" : "bg-current",
          )}
        />
      </span>
    </span>
  );
}

/**
 * Calm status for linked accounts (Open Banking AIS or BTC watch).
 * Compact: emerald (or slashed muted/amber) link icon. No pill in tables.
 * Non-compact error / disconnected keep short labels; copy is type-aware.
 * Hidden for manual accounts (default) so the hub stays quiet.
 */
export function AccountConnectionBadge({
  connectionStatus,
  accountType,
  className,
  compact = false,
  aisRemoteCount = 0,
  aisRemoteLabels = [],
}: AccountConnectionBadgeProps) {
  const copy = useAccountsCopy();
  const badge = accountConnectionBadge(connectionStatus);
  if (!badge) return null;

  const btcWatch = accountConnectionUsesBtcWatchCopy(accountType);

  const label =
    badge.kind === "connected"
      ? copy.table.connectionConnected
      : badge.kind === "error"
        ? btcWatch
          ? copy.table.connectionErrorBtc
          : copy.table.connectionError
        : copy.table.connectionDisconnected;

  const aria =
    badge.kind === "connected"
      ? btcWatch
        ? copy.table.connectionConnectedAriaBtc
        : formatAisLinkedRemoteAria({
            remoteCount: aisRemoteCount,
            labels: aisRemoteLabels,
            fallback: copy.table.connectionConnectedAria,
            countLabel: copy.table.connectionConnectedCountAria,
          })
      : badge.kind === "error"
        ? btcWatch
          ? copy.table.connectionErrorAriaBtc
          : copy.table.connectionErrorAria
        : btcWatch
          ? copy.table.connectionDisconnectedAriaBtc
          : copy.table.connectionDisconnectedAria;

  if (compact && badge.kind === "connected") {
    return <AccountConnectedIconMark ariaLabel={aria} className={className} />;
  }
  if (compact) {
    return (
      <AccountDisconnectedIconMark
        ariaLabel={aria}
        tone={badge.kind === "error" ? "warn" : "idle"}
        className={className}
      />
    );
  }

  return (
    <CaptainStatusPill
      tone={badge.tone}
      label={label}
      compact={compact}
      aria-label={aria}
      className={className}
    />
  );
}
