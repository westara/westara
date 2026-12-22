import { describe, expect, it } from "vitest";

import {
  bitcoinMarkLinesForAccount,
  btcWalletBookSymbol,
  btcWalletChainOrBitcoin,
  btcWalletLedgerPrefix,
  btcWalletLedgerSymbol,
  parseBtcWalletChain,
} from "@/lib/captain/accounts/btc-wallet-chain-shared";

describe("btc wallet chain", () => {
  it("keeps a blank legacy wallet on SHA-256 Bitcoin", () => {
    expect(parseBtcWalletChain(null)).toBeNull();
    expect(parseBtcWalletChain("")).toBeNull();
    expect(parseBtcWalletChain("liquid")).toBeNull();
    expect(btcWalletChainOrBitcoin(null)).toBe("bitcoin");
    expect(btcWalletBookSymbol("bitcoin")).toBe("BTC");
    expect(btcWalletLedgerPrefix("bitcoin")).toBe("btc");
  });

  it("books the BLAKE2b choice as BTCB2 with xbt refs", () => {
    expect(parseBtcWalletChain(" XBT ")).toBe("xbt");
    expect(btcWalletChainOrBitcoin("xbt")).toBe("xbt");
    expect(btcWalletBookSymbol("xbt")).toBe("BTCB2");
    expect(btcWalletLedgerSymbol("btc_wallet", "xbt")).toBe("BTCB2");
    expect(btcWalletLedgerSymbol("btc_wallet", null)).toBe("BTC");
    expect(btcWalletLedgerSymbol("btc_wallet", "bitcoin")).toBe("BTC");
    expect(btcWalletLedgerSymbol("btc_exchange", "xbt")).toBeNull();
    expect(btcWalletLedgerPrefix("xbt")).toBe("xbt");
  });

  it("picks Bitcoin disc bars from the account chain", () => {
    expect(bitcoinMarkLinesForAccount("btc_wallet", null)).toBe(1);
    expect(bitcoinMarkLinesForAccount("btc_wallet", "bitcoin")).toBe(1);
    expect(bitcoinMarkLinesForAccount("btc_wallet", "xbt")).toBe(2);
    expect(bitcoinMarkLinesForAccount("btc_exchange", "xbt")).toBe(1);
    expect(bitcoinMarkLinesForAccount("bank_cash", "xbt")).toBeNull();
  });
});
