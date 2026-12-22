import type { useFleetCopy } from "@/hooks/use-fleet-copy";
import type { FleetReportPdfLabels } from "@/lib/captain/fleet/fleet-report-pdf";
import type { FleetAccount, FleetRow } from "@/lib/captain/fleet/fleet-shared";
import type { FxRateInfoMap } from "@/lib/captain/fx/fx-shared";
import type { UserInstrumentRow } from "@/lib/captain/pricing/instrument-shared";
import type { StatementSleeveView } from "@/lib/captain/statements/statement-shared";

export type FleetPageClientProps = {
  initialRows: FleetRow[];
  initialAccounts: FleetAccount[];
  baseCurrency: string;
  fxAsOf?: string | null;
  fxStale?: boolean;
  /** ECB reference-rate observation date (ISO) when FX is a daily reference. */
  fxReferenceDate?: string | null;
  /** Own FX source per currency; labels read this, not the page date. */
  fxRateInfo?: FxRateInfoMap;
  highlightSymbol?: string;
  initialAccountIds?: string[];
  knownInstruments?: UserInstrumentRow[];
  initialStatements?: StatementSleeveView[];
};

export function rowsWithWeight(rows: FleetRow[], totalAum: number): FleetRow[] {
  return rows.map((row) => ({
    ...row,
    weightPct:
      row.weightPct ??
      (totalAum > 0 && row.marketValue != null
        ? (row.marketValue / totalAum) * 100
        : null),
  }));
}

export function buildFleetReportPdfLabels(
  fleetCopy: ReturnType<typeof useFleetCopy>,
): FleetReportPdfLabels {
  const p = fleetCopy.pdf;
  return {
    brand: p.brand,
    confidential: p.confidential,
    personalData: p.personalData,
    generatedTemplate: p.generatedTemplate,
    footer: p.footer,
    footerSecondary: p.footerSecondary,
    pageOf: p.pageOf,
    showingOf: p.showingOf,
    truncatedCsvHint: p.truncatedCsvHint,
    refTemplate: p.refTemplate,
    title: p.title,
    heroLabel: p.heroLabel,
    positions: p.positions,
    unrealized: p.unrealized,
    costBasis: p.costBasis,
    weightOfAum: p.weightOfAum,
    topHoldings: p.topHoldings,
    detailTitle: p.detailTitle,
    colSymbol: fleetCopy.columnLabel("symbol"),
    colAccount: fleetCopy.columnLabel("accountName"),
    colQty: fleetCopy.columnLabel("quantity"),
    colMarketValue: fleetCopy.columnLabel("marketValue"),
    colUnrealized: fleetCopy.columnLabel("unrealizedPnl"),
    colUnrealizedPct: fleetCopy.columnLabel("unrealizedPct"),
    colWeight: fleetCopy.columnLabel("weightPct"),
  };
}
