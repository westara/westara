"use client";

import {
  Bitcoin,
  CandlestickChart,
  Coins,
  CreditCard,
  Gem,
  Handshake,
  Home,
  Landmark,
  LandPlot,
  Package,
  Tickets,
  Wallet,
} from "lucide-react";

import { CarSymbol } from "@/components/captain/budget/westara-shared-symbols";
import { BitcoinChainMark } from "@/components/captain/holdings/bitcoin-chain-mark";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { accountTypeMarkKind } from "@/lib/captain/accounts/accounts-settings-shared";
import { bitcoinMarkLinesForAccount } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import { institutionLogoDisplayUrl } from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import { cn } from "@/lib/utils";

/** List / picker type marks — Brand Lab chrome ids `account-type-*`. */
export const ACCOUNT_TYPE_MARK_ICONS = {
  cash: Landmark,
  /** Bar — cash with no bank, institution, or IBAN. Giro stays Landmark. */
  cashOnHand: Wallet,
  /** Kreditkarte (`credit_card`; legacy rows may be `bank_cash`). */
  card: CreditCard,
  portfolio: CandlestickChart,
  /** End-value depot. Coins, not a trade chart. */
  statement: Coins,
  btc: Bitcoin,
  /** Real estate (`home` / `property`). */
  illiquid: Home,
  /** Undeveloped land. Still stored as `home`. */
  land: LandPlot,
  /** Same side-view car as the Transport category. */
  vehicle: CarSymbol,
  valuable: Gem,
  /** Art, jewelry, or machinery. Still stored as `valuable`. */
  misc: Package,
  /** Kredit. Not the Konten nav mark. */
  loan: Handshake,
  /** Mitgliedschaft / Geschäftsanteil. Not a depot chart. */
  membership: Tickets,
  /** Leftover Sonstiges until backfill. */
  other: Handshake,
} as const;

type AccountTypeMarkProps = {
  type: string;
  label: string;
  /** Bank or eToro mark from a live link — replaces the type glyph. */
  logoUrl?: string | null;
  /** Catalog / account institution name — used to pick a brand mark. */
  institutionName?: string | null;
  /** Bar row. Giro and the stored Bargeld type stay on Landmark. */
  cashOnHand?: boolean;
  /** The flagged Portemonnaie. Ordinary Bargeld stays the muted wallet. */
  accent?: boolean;
  /** Karte row. Giro stays Landmark. */
  card?: boolean;
  /** End-value depot. Keeps the coins mark even when a bank logo exists. */
  statementBook?: boolean;
  /**
   * Bitcoin account identity. Draws the 32px disc from `btcChain`.
   * Omitted on the type catalog, which stays the Lucide glyph in the same box.
   */
  bitcoinMark?: boolean;
  /** `accounts.network`. Blank is SHA-256. Ignored for an exchange. */
  btcChain?: string | null;
  /** Expose the type name when there is no type column (mobile). */
  labelled?: boolean;
  /**
   * `well` — 32 px list/picker mark, same box as the Bitcoin disc.
   * `glyph` — compact muted type icon for table / filter rows.
   */
  variant?: "well" | "glyph";
  className?: string;
};

/** Compact muted type icon for tables, chips, and filter lists. */
export function AccountTypeGlyph({
  type,
  muted = false,
  className,
}: {
  type?: string | null;
  muted?: boolean;
  className?: string;
}) {
  const accountsCopy = useAccountsCopy();
  const resolved = type?.trim() || "other";
  return (
    <AccountTypeMark
      type={resolved}
      label={accountsCopy.accountTypeListLabel(resolved)}
      variant="glyph"
      className={cn(muted && "opacity-45", className)}
    />
  );
}

/**
 * Account type mark — 32 px well for lists/picker, compact muted glyph for tables.
 * Linked cash may show the bank logo in the well variant.
 */
export function AccountTypeMark({
  type,
  label,
  logoUrl,
  institutionName,
  cashOnHand = false,
  accent = false,
  card = false,
  statementBook = false,
  bitcoinMark = false,
  btcChain = null,
  labelled = false,
  variant = "well",
  className,
}: AccountTypeMarkProps) {
  const Icon =
    ACCOUNT_TYPE_MARK_ICONS[
      accountTypeMarkKind(type, { cashOnHand, card, statementBook })
    ];
  const glyphClass = accent
    ? "text-[var(--captain-gold)]"
    : "text-muted-foreground";
  const coinLines =
    variant === "well" && bitcoinMark
      ? bitcoinMarkLinesForAccount(type, btcChain)
      : null;

  if (coinLines) {
    // Same rounded tile as a bank logo. Scale the disc so the orange fills
    // the square; the chain bars stay inside the crop.
    const tileClass = cn(
      "inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border/50 bg-[var(--captain-btc)]",
      className,
    );
    const disc = (
      <BitcoinChainMark
        lines={coinLines}
        label={label}
        className="scale-[1.28]"
      />
    );
    if (labelled) {
      return (
        <span className={tileClass} role="img" aria-label={label}>
          {disc}
        </span>
      );
    }
    return (
      <span className={tileClass} title={label} aria-hidden>
        {disc}
      </span>
    );
  }

  if (variant === "glyph") {
    const glyph = (
      <Icon className={cn("size-4 shrink-0", glyphClass)} aria-hidden />
    );
    if (labelled) {
      return (
        <span
          className={cn("inline-flex shrink-0 items-center", className)}
          role="img"
          aria-label={label}
        >
          {glyph}
        </span>
      );
    }
    return (
      <span
        className={cn("inline-flex shrink-0 items-center", className)}
        title={label}
        aria-hidden
      >
        {glyph}
      </span>
    );
  }

  const safeLogo = statementBook
    ? null
    : institutionLogoDisplayUrl(logoUrl, institutionName);
  const markClass = cn(
    "inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md border",
    accent
      ? "border-[var(--captain-gold)]/45 text-[var(--captain-gold)]"
      : "border-border/50 text-muted-foreground",
    className,
  );

  if (safeLogo) {
    return (
      <InstitutionLogoMark
        url={safeLogo}
        className={className}
        labelled={labelled}
        label={label}
      />
    );
  }

  if (labelled) {
    return (
      <span className={markClass} role="img" aria-label={label}>
        <Icon className="size-5" aria-hidden />
      </span>
    );
  }

  return (
    <span className={markClass} title={label} aria-hidden>
      <Icon className="size-5" aria-hidden />
    </span>
  );
}

/**
 * Bank / eToro tile — same CSS contain well as the connect-bank picker.
 */
export function InstitutionLogoMark({
  url,
  className,
  labelled = false,
  label,
}: {
  url: string;
  className?: string;
  labelled?: boolean;
  label?: string;
}) {
  const safeUrl = institutionLogoDisplayUrl(url) ?? url;
  return (
    <span
      className={cn(
        "inline-flex size-8 shrink-0 items-center justify-center overflow-hidden rounded-md border border-border/50 bg-white bg-contain bg-center bg-no-repeat",
        className,
      )}
      style={{ backgroundImage: `url(${JSON.stringify(safeUrl)})` }}
      {...(labelled
        ? { role: "img" as const, "aria-label": label }
        : { title: label, "aria-hidden": true as const })}
    />
  );
}
