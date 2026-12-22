"use client";

import { BitcoinChainMark } from "@/components/captain/holdings/bitcoin-chain-mark";
import {
  HoldingLogo,
  HoldingLogoCredit,
} from "@/components/captain/holdings/holding-logo";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  type HoldingLogoInput,
  resolveHoldingLogo,
} from "@/lib/captain/holdings/holding-logo-shared";
import { XBT_FORK_BOOK_SYMBOL } from "@/lib/captain/pricing/xbt-live-shared";

const COINS: readonly { label: string; detail: string; lines: 1 | 2 }[] = [
  { label: "Bitcoin BTC", detail: "SHA-256", lines: 1 },
  {
    label: "Bitcoin XBT",
    detail: `${XBT_FORK_BOOK_SYMBOL} · Blake2b`,
    lines: 2,
  },
];

const SAMPLES: readonly { label: string; holding: HoldingLogoInput }[] = [
  {
    label: "ISIN",
    holding: {
      symbol: "AAPL",
      name: "Apple",
      isin: "US0378331005",
      assetClass: "us_equity",
    },
  },
  {
    label: "No ISIN",
    holding: { symbol: "SAP.DE", name: "SAP", assetClass: "eu_equity" },
  },
  {
    label: "iShares",
    holding: {
      symbol: "EUNL",
      name: "iShares Core MSCI World",
      isin: "IE00B4L5Y983",
      assetClass: "etf",
    },
  },
];

function sampleDetail(holding: HoldingLogoInput): string {
  const mark = resolveHoldingLogo(holding);
  if (mark.kind === "isin") return mark.isin;
  if (mark.kind === "crypto") return `crypto ${mark.symbol}`;
  if (mark.kind === "bitcoin") return `bitcoin ${mark.lines}`;
  if (mark.kind === "initials") return `initials ${mark.letters}`;
  return "none";
}

/**
 * Ops check for holding marks. Shows the domain we send, never the ISIN.
 * Merchant pins stay on the queue below.
 */
export function HoldingLogoOpsCard() {
  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-surface)]">
      <CardHeader>
        <CardTitle className="text-base text-[var(--ops-fg)]">
          Holding marks
        </CardTitle>
        <CardDescription className="text-[var(--ops-muted)]">
          A stock or ETF is looked up by ISIN. Bitcoin uses the B mark. One line
          is SHA-256. Two lines are Blake2b, shown as Bitcoin XBT and booked as
          BTCB2. The browser loads /api/logos for an ISIN. A miss shows
          initials. A ticker or a company name is not a lookup.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="flex flex-wrap gap-x-6 gap-y-3">
          {COINS.map((coin) => (
            <li key={coin.label} className="flex items-center gap-2">
              <BitcoinChainMark lines={coin.lines} />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-[var(--ops-fg)]">
                  {coin.label}
                </span>
                <span className="block font-mono text-[11px] text-[var(--ops-muted)]">
                  {coin.detail}
                </span>
              </span>
            </li>
          ))}
          {SAMPLES.map((sample) => (
            <li key={sample.label} className="flex items-center gap-2">
              <HoldingLogo holding={sample.holding} />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-[var(--ops-fg)]">
                  {sample.label}
                </span>
                <span className="block font-mono text-[11px] text-[var(--ops-muted)]">
                  {sampleDetail(sample.holding)}
                </span>
              </span>
            </li>
          ))}
        </ul>
        <HoldingLogoCredit show />
      </CardContent>
    </Card>
  );
}
