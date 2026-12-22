"use client";

import { Clock, FileDown, PenLine, Radio, StickyNote } from "lucide-react";

import { AccountTypeGlyph } from "@/components/captain/accounts/account-type-mark";
import { CaptainHelpInfotip } from "@/components/captain/captain-help-infotip";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { TransactionBadge } from "@/components/ui/transaction-badge";
import { useAccountDisplayName } from "@/hooks/use-account-display-name";
import { useInstrumentSetupCopy } from "@/hooks/use-instrument-setup-copy";
import { captainCoinTicker } from "@/lib/captain/bridge/treasury-shared";
import {
  isLogbookCashSymbol,
  logbookInstrumentNeedsFeedAttention,
  resolveLogbookInstrumentForFeed,
  type UserInstrumentRow,
} from "@/lib/captain/pricing/instrument-shared";
import {
  logbookRowBadgeKind,
  logbookRowBadgeType,
} from "@/lib/captain/reports/logbook-shared";
import type { LogbookOpeningProvenance } from "@/lib/captain/reports/logbook-table-shared";
import { cn } from "@/lib/utils";

/** Compact numeric cluster so Wert and Konto can breathe. */
export const LOGBOOK_COL_PRICE = "w-[5.75rem] px-1.5";
export const LOGBOOK_COL_FEE_TAX = "w-[4.75rem] px-1";
export const LOGBOOK_COL_VALUE = "pr-4";
export const LOGBOOK_COL_ACCOUNT = "pl-4 min-w-[8.5rem]";
export const LOGBOOK_COL_PRICE_HEAD = "w-[5.75rem] [&_button]:px-1.5";
export const LOGBOOK_COL_FEE_TAX_HEAD = "w-[4.75rem] [&_button]:px-1";
export const LOGBOOK_COL_VALUE_HEAD = "[&_button]:pr-4";
export const LOGBOOK_COL_ACCOUNT_HEAD = "min-w-[8.5rem] [&_button]:pl-4";

export function LogbookActivityTypeBadge({
  row,
  snapshotLabel,
  adjustmentLabel,
  typeLabel,
  className,
  showIcon,
  size,
  tone,
  help,
  helpAria,
}: {
  row: {
    transactionType: string;
    notes?: string | null;
    externalRef?: string | null;
  };
  snapshotLabel: string;
  adjustmentLabel: string;
  typeLabel: string;
  className?: string;
  showIcon?: boolean;
  size?: "sm" | "md";
  tone?: "default" | "subtle";
  help?: string;
  helpAria?: string;
}) {
  const kind = logbookRowBadgeKind(row);
  const label =
    kind === "snapshot"
      ? snapshotLabel
      : kind === "adjustment"
        ? adjustmentLabel
        : typeLabel;
  const badge = (
    <TransactionBadge
      type={logbookRowBadgeType(kind, row.transactionType)}
      label={label}
      className={className}
      showIcon={showIcon}
      size={size}
      tone={tone}
    />
  );
  if (kind !== "adjustment" || !help?.trim()) return badge;
  return (
    <span className="inline-flex min-w-0 items-center gap-0.5">
      {badge}
      <CaptainHelpInfotip
        help={help}
        ariaLabel={helpAria?.trim() || help}
        stopPropagation
        align="start"
        triggerClassName="size-5 text-muted-foreground/70 hover:bg-muted/50 hover:text-muted-foreground focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40"
        iconClassName="size-3"
        contentClassName="max-w-[16rem]"
      />
    </span>
  );
}

/**
 * Quiet name-column meta: opening provenance (import vs manual) + notes.
 * Broker trades keep provenance in the edit sheet only.
 */
export function LogbookRowMetaIcons({
  openingProvenance = null,
  hasNotes = false,
  importedLabel,
  manualLabel,
  hasNotesLabel,
  className,
}: {
  openingProvenance?: LogbookOpeningProvenance | null;
  hasNotes?: boolean;
  importedLabel: string;
  manualLabel: string;
  hasNotesLabel: string;
  className?: string;
}) {
  if (!openingProvenance && !hasNotes) return null;

  const imported = importedLabel.trim() || "Imported";
  const manual = manualLabel.trim() || "Manual";
  const notes = hasNotesLabel.trim() || "Has notes";

  return (
    <span
      className={cn("inline-flex shrink-0 items-center gap-1", className)}
      data-testid="logbook-row-meta-icons"
    >
      {openingProvenance === "import" ? (
        <span
          role="img"
          className="inline-flex"
          title={imported}
          aria-label={imported}
        >
          <FileDown
            className="size-3 text-[var(--captain-gold-dim)]/80"
            aria-hidden
          />
        </span>
      ) : null}
      {openingProvenance === "manual" ? (
        <span
          role="img"
          className="inline-flex"
          title={manual}
          aria-label={manual}
        >
          <PenLine
            className="size-3 text-[var(--captain-gold-dim)]/80"
            aria-hidden
          />
        </span>
      ) : null}
      {hasNotes ? (
        <span
          role="img"
          className="inline-flex"
          title={notes}
          aria-label={notes}
        >
          <StickyNote
            className="size-3 text-[var(--captain-gold-dim)]/80"
            aria-hidden
          />
        </span>
      ) : null}
    </span>
  );
}

export function LogbookTickerLink({
  symbol,
  name,
  instrumentBySymbol,
  onConfigureFeed,
  className,
  tone = "gold",
}: {
  symbol: string;
  name?: string | null;
  instrumentBySymbol: Map<string, UserInstrumentRow>;
  onConfigureFeed?: (instrument: UserInstrumentRow) => void;
  className?: string;
  /** Phone rows keep gold for the amount only. */
  tone?: "gold" | "quiet";
}) {
  const setupCopy = useInstrumentSetupCopy();
  const instrument = resolveLogbookInstrumentForFeed(
    symbol,
    instrumentBySymbol,
    name,
  );
  const baseClass = cn(
    "font-mono underline-offset-2 hover:underline",
    tone === "quiet"
      ? "font-normal text-foreground"
      : "text-[var(--captain-gold)]",
    className,
  );

  if (!onConfigureFeed || !instrument) {
    return <span className={baseClass}>{captainCoinTicker(symbol)}</span>;
  }

  return (
    <button
      type="button"
      className={cn(
        baseClass,
        "rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
      )}
      aria-label={setupCopy.ariaConfigureListing(captainCoinTicker(symbol))}
      onClick={(event) => {
        event.stopPropagation();
        onConfigureFeed(instrument);
      }}
    >
      {captainCoinTicker(symbol)}
    </button>
  );
}

export function LogbookAccountFilterButton({
  accountId,
  accountName,
  accountType,
  onFilter,
  className,
  iconOnly = false,
}: {
  accountId: string;
  accountName: string;
  accountType?: string | null;
  onFilter: (accountId: string) => void;
  className?: string;
  /** Phone rows name the account in the page pill. Keep the glyph only. */
  iconOnly?: boolean;
}) {
  const accountDisplayName = useAccountDisplayName();
  const label = accountDisplayName(accountName);
  return (
    <button
      type="button"
      className={cn(
        "inline-flex min-w-0 max-w-full items-center gap-1.5 rounded-md text-left text-sm text-muted-foreground transition-colors hover:text-[var(--captain-gold)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/40",
        className,
        iconOnly &&
          "captain-touch size-11 min-h-11 min-w-11 max-w-none shrink-0 justify-center gap-0 p-0",
      )}
      onClick={(event) => {
        event.stopPropagation();
        onFilter(accountId);
      }}
      aria-label={`Filter logbook by ${label}`}
    >
      <AccountTypeGlyph type={accountType} />
      {iconOnly ? null : <span className="truncate">{label}</span>}
    </button>
  );
}

export function LogbookFeedStatusBadge({
  symbol,
  name,
  instrumentBySymbol,
  onConfigureFeed,
}: {
  symbol: string;
  name?: string | null;
  instrumentBySymbol: Map<string, UserInstrumentRow>;
  onConfigureFeed?: (instrument: UserInstrumentRow) => void;
}) {
  const setupCopy = useInstrumentSetupCopy();
  if (isLogbookCashSymbol(symbol)) return null;
  const instrument = resolveLogbookInstrumentForFeed(
    symbol,
    instrumentBySymbol,
    name,
  );
  if (!instrument || !logbookInstrumentNeedsFeedAttention(instrument)) {
    return null;
  }

  const noFeed = !instrument.quoteVerifiedAt;
  const statusLabel = noFeed
    ? setupCopy.badgeNoFeed
    : setupCopy.feedStatusLabel(instrument.priceFeedStatus);
  const Icon = noFeed ? Radio : Clock;

  return (
    <TooltipProvider delay={200}>
      <Tooltip>
        <TooltipTrigger
          type="button"
          className="inline-flex size-4 shrink-0 items-center justify-center rounded-sm text-amber-600 dark:text-amber-400 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-[var(--captain-gold)]/40"
          aria-label={
            onConfigureFeed ? setupCopy.ariaFixListing(symbol) : statusLabel
          }
          onClick={(event) => {
            event.stopPropagation();
            onConfigureFeed?.(instrument);
          }}
        >
          <Icon className="size-3.5" aria-hidden />
        </TooltipTrigger>
        <TooltipContent>{statusLabel}</TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
