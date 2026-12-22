import { describe, expect, it } from "vitest";
import {
  emptyIbkrSkipCounts,
  ibkrFlexCashReportForAccount,
  ibkrHistoryWindow,
  ibkrHistoryWindowsToFetch,
  ingestibleIbkrOpenQty,
  mapIbkrFlexStatement,
  parseIbkrFlexStatementXml,
} from "@/lib/captain/ibkr-connect/ibkr-connect-ingest-shared";
import {
  parseIbkrFlexSendResponse,
  xmlElementText,
} from "@/lib/captain/ibkr-connect/ibkr-flex-xml-shared";
import {
  isIbkrCsv,
  parseIbkrCsvWithMeta,
} from "@/lib/captain/import/parsers/ibkr-parser";

const FLEX_XML = `<?xml version="1.0"?>
<FlexQueryResponse>
  <FlexStatements>
    <FlexStatement accountId="U1234567">
      <Trades>
        <Trade accountId="U1234567" symbol="AAPL" description="APPLE" isin="US0378331005" assetCategory="STK" buySell="BUY" quantity="10" tradePrice="150" ibCommission="-1" currency="USD" fxRateToBase="0.92" tradeDate="20240115" ibExecID="EXE1" tradeID="TRD1" openCloseIndicator="O" levelOfDetail="EXECUTION" />
        <Trade accountId="U1234567" symbol="AAPL" assetCategory="STK" buySell="BUY" quantity="10" tradePrice="150" currency="USD" tradeDate="20240115" tradeID="TRD1" openCloseIndicator="O" levelOfDetail="ORDER" />
        <Trade accountId="U9999999" symbol="NVDA" assetCategory="STK" buySell="BUY" quantity="1" tradePrice="100" currency="USD" tradeDate="20240115" ibExecID="EXE-OTHER" openCloseIndicator="O" />
        <Trade accountId="U1234567" symbol="AAPL" assetCategory="OPT" buySell="BUY" quantity="1" tradePrice="2" currency="USD" tradeDate="20240116" ibExecID="EXE-OPT" />
        <Trade accountId="U1234567" symbol="MSFT" assetCategory="STK" buySell="SELL" quantity="5" tradePrice="400" currency="USD" tradeDate="20240117" ibExecID="EXE-SHORT" openCloseIndicator="O" />
        <Trade accountId="U1234567" symbol="AAPL" assetCategory="STK" buySell="SELL" quantity="-8" tradePrice="151" currency="USD" fxRateToBase="0.92" tradeDate="20240118" ibExecID="EXE-CLOSE" openCloseIndicator="C" />
        <Trade accountId="U1234567" symbol="TSLA" assetCategory="STK" buySell="BUY" quantity="3" tradePrice="200" currency="USD" tradeDate="20240119" ibExecID="EXE-COVER" openCloseIndicator="C" />
      </Trades>
      <CashTransactions>
        <CashTransaction accountId="U1234567" type="Deposits" amount="1000" currency="USD" transactionID="CASH1" dateTime="20240110" />
        <CashTransaction accountId="U1234567" type="Dividends" amount="12.5" currency="USD" symbol="AAPL" isin="US0378331005" transactionID="DIV1" dateTime="20240120" />
      </CashTransactions>
      <CashReport>
        <CashReportCurrency accountId="U1234567" currency="USD" settledCash="2500" />
        <CashReportCurrency accountId="U1234567" currency="BASE" settledCash="9999" />
      </CashReport>
      <OpenPositions>
        <OpenPosition accountId="U1234567" symbol="AAPL" assetCategory="STK" position="10" levelOfDetail="SUMMARY" />
        <OpenPosition accountId="U1234567" symbol="AAPL" assetCategory="STK" position="10" levelOfDetail="LOT" />
      </OpenPositions>
    </FlexStatement>
  </FlexStatements>
</FlexQueryResponse>`;

describe("ibkr flex xml", () => {
  it("parses SendRequest success and errors", () => {
    const ok = parseIbkrFlexSendResponse(
      `<FlexStatementResponse><Status>Success</Status><ReferenceCode>99</ReferenceCode><Url>https://gdcdyn.interactivebrokers.com/x</Url></FlexStatementResponse>`,
    );
    expect(ok.ok).toBe(true);
    expect(ok.referenceCode).toBe("99");
    expect(xmlElementText("<A>hi</A>", "A")).toBe("hi");
  });

  it("maps persistable long STK and cash, skips options and opening shorts", () => {
    const statement = parseIbkrFlexStatementXml(FLEX_XML);
    expect(statement.liveAccountIds).toEqual(["U1234567", "U9999999"]);
    expect(statement.hasTradesSection).toBe(true);
    const mapped = mapIbkrFlexStatement({
      statement,
      accountName: "Interactive Brokers",
      linkedAccountId: "U1234567",
    });
    expect(mapped.rows.map((r) => r["External Ref"])).toEqual([
      "ibkr:U1234567:exe:EXE1",
      "ibkr:U1234567:exe:EXE-CLOSE",
      "ibkr:U1234567:csh:CASH1",
      "ibkr:U1234567:csh:DIV1",
    ]);
    expect(mapped.skipped.options).toBe(1);
    expect(mapped.skipped.shorts).toBe(2);
    expect(mapped.skipped.unmapped).toBeGreaterThanOrEqual(2);
    expect(ingestibleIbkrOpenQty(statement.openPositions, "U1234567")).toBe(10);
    expect(
      ibkrFlexCashReportForAccount(statement.cashReport, "U1234567").map(
        (row) => row.currency,
      ),
    ).toEqual(["USD"]);
    expect(mapped.rows[0]?.Type).toBe("Buy");
    expect(mapped.rows[1]?.Type).toBe("Sell");
    expect(mapped.rows[1]?.Qty).toBe(8);
    expect(mapped.rows[1]?.["FX Rate"]).toBe(0.92);
    expect(mapped.rows[2]?.Type).toBe("Transfer In");
    expect(mapped.rows[3]?.Type).toBe("Dividend");
  });

  it("builds 365-day Flex windows from the cursor", () => {
    const first = ibkrHistoryWindow({
      todayIso: "2026-09-14",
      cursorMinDate: null,
    });
    expect(first?.td).toBe("20260914");
    expect(first?.fd).toBe("20250915");
    const next = ibkrHistoryWindow({
      todayIso: "2026-09-14",
      cursorMinDate: first?.oldestIso ?? null,
    });
    expect(next?.td).toBe("20250914");
  });

  it("always includes the latest window plus an older cursor", () => {
    expect(
      ibkrHistoryWindowsToFetch({
        todayIso: "2026-09-14",
        cursorMinDate: null,
      }).map((w) => w.kind),
    ).toEqual(["latest"]);
    expect(
      ibkrHistoryWindowsToFetch({
        todayIso: "2026-09-14",
        cursorMinDate: "2025-09-15",
      }).map((w) => ({ kind: w.kind, td: w.td })),
    ).toEqual([
      { kind: "latest", td: "20260914" },
      { kind: "backfill", td: "20250914" },
    ]);
  });

  it("keeps one Cash Report row per CCY and prefers Currency over Summary", () => {
    const rows = ibkrFlexCashReportForAccount(
      [
        {
          accountId: "U1234567",
          currency: "USD",
          settledCash: 1,
          levelOfDetail: "Summary",
        },
        {
          accountId: "U1234567",
          currency: "USD",
          settledCash: 2500,
          levelOfDetail: "Currency",
        },
        {
          accountId: "U1234567",
          currency: "BASE",
          settledCash: 9999,
        },
      ],
      "U1234567",
    );
    expect(rows).toEqual([
      {
        accountId: "U1234567",
        currency: "USD",
        settledCash: 2500,
        levelOfDetail: "Currency",
      },
    ]);
  });
});

describe("ibkr csv parser", () => {
  const csv = `ClientAccountID,AssetClass,Symbol,Buy/Sell,Quantity,TradePrice,IBCommission,CurrencyPrimary,TradeDate,IBExecID,TradeID,ISIN,Open/CloseIndicator,DataDiscriminator
U1234567,STK,AAPL,BUY,10,150,-1,USD,20240115,EXE1,TRD1,US0378331005,O,Trade
U1234567,STK,AAPL,BUY,10,150,0,USD,20240115,,TRD1,US0378331005,O,Order
U1234567,STK,AAPL,SELL,-8,151,0,USD,20240118,EXE-CLOSE,TRD3,US0378331005,C,Trade
U1234567,OPT,AAPL,BUY,1,2,0,USD,20240116,EXE-OPT,TRD2,,O,Trade`;

  it("detects and maps Flex CSV with the same identity", () => {
    expect(isIbkrCsv(csv)).toBe(true);
    const parsed = parseIbkrCsvWithMeta(csv);
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0]?.["External Ref"]).toBe("ibkr:U1234567:exe:EXE1");
    expect(parsed.rows[1]?.["External Ref"]).toBe(
      "ibkr:U1234567:exe:EXE-CLOSE",
    );
    expect(parsed.rows[1]?.Type).toBe("Sell");
    expect(parsed.skipped.options).toBe(1);
    expect(emptyIbkrSkipCounts().shorts).toBe(0);
  });
});
