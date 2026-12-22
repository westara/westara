import { describe, expect, it } from "vitest";
import {
  classifyIbkrAssetCategory,
  ibkrImportIdentity,
  isIbkrCashReportCurrency,
  isIbkrCoveringBuy,
  isIbkrImportExternalRef,
  isIbkrLiveAccountId,
  isIbkrOpeningShort,
  isIbkrPaperAccountId,
  isIbkrPersistableExecutionDetail,
  isIbkrPersistableOpenPositionDetail,
  isIbkrSkippedShort,
  isIbkrSkippedTradeDetail,
  parseIbkrFlexDate,
} from "@/lib/captain/import/parsers/ibkr-identity-shared";

describe("ibkr identity", () => {
  it("prefers exec id over trade id", () => {
    expect(
      ibkrImportIdentity({
        accountId: "U1234567",
        ibExecId: "exe-1",
        tradeId: "trd-9",
      }),
    ).toBe("ibkr:U1234567:exe:exe-1");
    expect(
      ibkrImportIdentity({
        accountId: "u1234567",
        tradeId: "trd-9",
      }),
    ).toBe("ibkr:U1234567:trd:trd-9");
    expect(
      ibkrImportIdentity({
        accountId: "U1234567",
        transactionId: "csh-3",
      }),
    ).toBe("ibkr:U1234567:csh:csh-3");
  });

  it("detects live vs paper U-accounts", () => {
    expect(isIbkrLiveAccountId("U1234567")).toBe(true);
    expect(isIbkrPaperAccountId("DU1234567")).toBe(true);
    expect(isIbkrLiveAccountId("DU1234567")).toBe(false);
    expect(isIbkrImportExternalRef("ibkr:U1:exe:x")).toBe(true);
    expect(isIbkrImportExternalRef("etoro:pos:1:open")).toBe(false);
  });

  it("skips options futures and opening shorts", () => {
    expect(classifyIbkrAssetCategory("STK")).toBeNull();
    expect(classifyIbkrAssetCategory("OPT")).toBe("options");
    expect(classifyIbkrAssetCategory("FUT")).toBe("futures");
    expect(classifyIbkrAssetCategory("CFD")).toBe("unmapped");
    expect(
      isIbkrOpeningShort({ buySell: "SELL", openClose: "O", quantity: 10 }),
    ).toBe(true);
    expect(
      isIbkrOpeningShort({
        buySell: "SELL",
        openClose: "C",
        quantity: -8,
      }),
    ).toBe(false);
    expect(
      isIbkrSkippedShort({
        buySell: "SELL",
        openClose: "C",
        quantity: -8,
      }),
    ).toBe(false);
    expect(
      isIbkrCoveringBuy({ buySell: "BUY", openClose: "C", quantity: 3 }),
    ).toBe(true);
    expect(
      isIbkrSkippedShort({ buySell: "BUY", openClose: "C", quantity: 3 }),
    ).toBe(true);
    expect(
      isIbkrSkippedShort({
        buySell: "SELL",
        openClose: "C;O",
        quantity: -2,
      }),
    ).toBe(true);
  });

  it("keeps executions and skips order / closed-lot / BASE cash", () => {
    expect(isIbkrPersistableExecutionDetail("")).toBe(true);
    expect(isIbkrPersistableExecutionDetail("EXECUTION")).toBe(true);
    expect(isIbkrSkippedTradeDetail("ORDER")).toBe(true);
    expect(isIbkrSkippedTradeDetail("ClosedLot")).toBe(true);
    expect(isIbkrPersistableOpenPositionDetail("")).toBe(true);
    expect(isIbkrPersistableOpenPositionDetail("SUMMARY")).toBe(true);
    expect(isIbkrPersistableOpenPositionDetail("LOT")).toBe(false);
    expect(isIbkrCashReportCurrency("USD")).toBe(true);
    expect(isIbkrCashReportCurrency("BASE")).toBe(false);
    expect(isIbkrCashReportCurrency("TOTAL")).toBe(false);
  });

  it("parses Flex compact dates", () => {
    expect(parseIbkrFlexDate("20240115")).toBe("2024-01-15");
    expect(parseIbkrFlexDate("20240115;143000")).toBe("2024-01-15");
    expect(parseIbkrFlexDate("2024-01-15")).toBe("2024-01-15");
  });
});
