"use client";

import { Label } from "@/components/ui/label";
import { useImportCopy } from "@/hooks/use-import-copy";
import { formatInstrumentIdsLine } from "@/lib/captain/core/identity-shared";
import type {
  ImportInstrumentMapProposal,
  TransactionInstrumentMapping,
} from "@/lib/captain/import/import-instrument-map-shared";
import {
  knownPricingTickerForSymbol,
  knownPricingTickerForWkn,
} from "@/lib/captain/pricing/wkn-ticker-shared";
import { cn } from "@/lib/utils";

const NO_KNOWN_INSTRUMENTS: ImportInstrumentMapProposal[] = [];

type ImportInstrumentMapProps = {
  /** Trades that will be booked and still need a symbol. */
  proposals: ImportInstrumentMapProposal[];
  /** Already in the book. Shown as a whisper, with no symbol field. */
  known?: ImportInstrumentMapProposal[];
  mapping: TransactionInstrumentMapping;
  onMappingChange: (mapping: TransactionInstrumentMapping) => void;
  tickerOptions?: string[];
  /** Quieter chrome for right-sheet / quick import. */
  compact?: boolean;
};

function knownInstrumentTickers(
  known: readonly ImportInstrumentMapProposal[],
  mapping: TransactionInstrumentMapping,
): string[] {
  const seen = new Set<string>();
  const tickers: string[] = [];
  for (const proposal of known) {
    const ticker = (
      mapping[proposal.identityKey] ?? proposal.proposedTicker
    ).trim();
    if (!ticker || seen.has(ticker)) continue;
    seen.add(ticker);
    tickers.push(ticker);
  }
  return tickers;
}

export function ImportInstrumentMap({
  proposals,
  known = NO_KNOWN_INSTRUMENTS,
  mapping,
  onMappingChange,
  tickerOptions = [],
  compact = false,
}: ImportInstrumentMapProps) {
  const copy = useImportCopy();
  const knownTickers = knownInstrumentTickers(known, mapping);
  const knownLine =
    knownTickers.length > 0
      ? `${copy.instrumentMap.matchKind.existing} · ${knownTickers.join(", ")}`
      : null;

  if (proposals.length === 0) {
    return knownLine ? (
      <p
        className="captain-type-meta text-muted-foreground"
        data-testid="import-known-instruments"
      >
        {knownLine}
      </p>
    ) : null;
  }

  const needsAnyPick = proposals.some(
    (proposal) =>
      proposal.matchKind === "ambiguous" && !mapping[proposal.identityKey],
  );

  const setTicker = (identityKey: string, ticker: string) => {
    onMappingChange({
      ...mapping,
      [identityKey]: ticker,
    });
  };

  return (
    <section
      className={cn(
        compact
          ? "space-y-3 border-t border-border/40 pt-5"
          : "rounded-xl border border-border/50 px-4 py-4",
      )}
    >
      <div className="space-y-1">
        <p className="text-base font-semibold tracking-tight text-foreground sm:text-sm">
          {copy.instrumentMap.title}
        </p>
        {!compact || needsAnyPick ? (
          <p className="captain-type-meta text-muted-foreground">
            {copy.instrumentMap.description}
          </p>
        ) : null}
      </div>

      <ul
        className={cn(compact ? "divide-y divide-border/40" : "mt-1 space-y-3")}
      >
        {proposals.map((proposal) => {
          const selectId = `import-tx-instrument-${proposal.identityKey}`;
          const value =
            mapping[proposal.identityKey] ?? proposal.proposedTicker;
          const idLine = formatInstrumentIdsLine({
            wkn: proposal.wkn,
            isin: proposal.isin,
          });
          // Live seed follows WKN first (stable), then the captain Symbol the
          // user typed — so renaming TOI still shows 60D.F via WKN A2QGR3.
          const listingSeed =
            knownPricingTickerForWkn(proposal.wkn) ||
            knownPricingTickerForSymbol(value) ||
            proposal.proposedPricingTicker ||
            null;
          const needsPick =
            proposal.matchKind === "ambiguous" &&
            !mapping[proposal.identityKey];
          const bankSymbol = proposal.bankSymbol.trim();
          const idHasBank =
            idLine != null &&
            bankSymbol.length > 0 &&
            idLine.toUpperCase().includes(bankSymbol.toUpperCase());
          const identity = idLine
            ? idHasBank
              ? idLine
              : `${copy.instrumentMap.bankLabel(bankSymbol)} · ${idLine}`
            : bankSymbol
              ? copy.instrumentMap.bankLabel(bankSymbol)
              : null;
          const tradeCountLabel =
            !compact && proposal.tradeCount > 0
              ? copy.instrumentMap.tradeCount(proposal.tradeCount)
              : null;
          const facts = [identity, tradeCountLabel].filter(Boolean).join(" · ");
          const matchHint = [
            copy.instrumentMap.matchKind[proposal.matchKind],
            proposal.remapped ? copy.instrumentMap.remappedHint : null,
          ]
            .filter(Boolean)
            .join(" · ");
          const optionSet = new Set<string>(
            [
              ...tickerOptions,
              ...proposal.candidates,
              proposal.proposedTicker,
              proposal.bankSymbol,
              value,
            ].filter(Boolean),
          );
          const options = [...optionSet].sort((a, b) => a.localeCompare(b));

          return (
            <li
              key={proposal.identityKey}
              className={cn(
                compact
                  ? "space-y-2 py-3 first:pt-1"
                  : "grid gap-3 rounded-lg border border-border/50 bg-muted/10 px-3 py-3 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)] sm:items-start sm:gap-4",
                needsPick && !compact && "border-[var(--captain-gold)]/35",
              )}
            >
              <div className="min-w-0 space-y-0.5">
                <p className="truncate text-base font-medium text-foreground sm:text-sm">
                  {proposal.name || proposal.bankSymbol}
                </p>
                {facts ? (
                  <p
                    className={cn(
                      "captain-type-meta text-muted-foreground",
                      facts === idLine && "font-mono",
                    )}
                  >
                    {facts}
                  </p>
                ) : null}
                {!compact ? (
                  <p className="captain-type-meta text-muted-foreground">
                    {matchHint}
                  </p>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label
                  htmlFor={selectId}
                  className="captain-type-label text-muted-foreground"
                >
                  {copy.instrumentMap.yourTicker}
                </Label>
                <input
                  id={selectId}
                  list={`${selectId}-list`}
                  className={cn(
                    "captain-input captain-focus-ring captain-touch h-11 min-h-11 w-full px-3 font-mono text-base uppercase sm:h-10 sm:min-h-10 sm:text-sm",
                    needsPick && "border-[var(--captain-gold)]/50",
                  )}
                  value={value}
                  onChange={(event) =>
                    setTicker(
                      proposal.identityKey,
                      event.target.value.toUpperCase(),
                    )
                  }
                  placeholder={proposal.proposedTicker}
                  autoComplete="off"
                  spellCheck={false}
                />
                <datalist id={`${selectId}-list`}>
                  {options.map((option) => (
                    <option key={option} value={option} />
                  ))}
                </datalist>
                {listingSeed ? (
                  <p className="captain-type-meta font-mono text-muted-foreground/90">
                    {copy.instrumentMap.priceListingSeed(listingSeed)}
                  </p>
                ) : null}
                {compact ? (
                  <p className="captain-type-meta text-muted-foreground">
                    {matchHint}
                  </p>
                ) : null}
              </div>
            </li>
          );
        })}
      </ul>
      {knownLine ? (
        <p
          className="captain-type-meta text-muted-foreground"
          data-testid="import-known-instruments"
        >
          {knownLine}
        </p>
      ) : null}
    </section>
  );
}
